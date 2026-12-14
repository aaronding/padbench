// The engine source: the desktop app's native reader, reached through the Tauri host. The host
// relays the engine's JSON lines on a Channel; this source checks them with a LineParser, works
// out the offset between the engine's clock and the page's, and feeds the sink page times only.
// It follows the rules in contract.ts, "The host's commands".
//
// @tauri-apps/api is imported dynamically, when the source starts, so the website never loads it.

import type { Channel } from '@tauri-apps/api/core';
import { createContext } from 'svelte';
import {
  CLOCK_ROUND_TRIPS,
  ENGINE_ATTACH,
  ENGINE_SEND,
  KEYBOARD_KEY,
  RUMBLE_MAX_US,
  TONE_HIGHEST_HZ,
  TONE_LOWEST_HZ,
  TONE_MOST_AMPLITUDE,
  deviceKey,
  type CapSenseRow,
  type ClockCommand,
  type DeviceId,
  type DeviceInfo,
  type DeviceState,
  type EngineMessage,
  type HostEvent,
  type InputBatch,
  type InputSink,
  type InputSource,
  type KeyMap,
  type KeyboardCommand,
  type LightCommand,
  type RumbleCommand,
  type Micros,
  type SourceStatus,
  type STREAMS,
  type StreamCommand,
  type ToneCommand,
  type TriggerCommand
} from './contract';
import { fromHex, toHex } from './hex';
import type { OutputState, ToneSide } from './hid/formats';
import type { Lights } from './hid/reader';
import { LineParser } from './lines';

type Core = typeof import('@tauri-apps/api/core');

export interface EngineSourceOptions {
  /** Page time in milliseconds, as `performance.now()` gives it. Tests pass their own clock. */
  now?: () => number;
  /** The first `req`. Random unless a test needs to know it. */
  firstReq?: number;
}

/** An answer that has not come by then is lost: an attach's snapshot, or a clock. */
const ANSWER_TIMEOUT_MS = 1000;

/**
 * The pause before attaching again, by how many attaches in a row have not reached a clock
 * offset: none after the first, since one lost line is common, then longer each time, up to the
 * last. An engine that is slow to start (a first run, an antivirus scan) answers in the end, so
 * the source never gives up; the pauses keep a stuck one from being asked many times a second.
 */
const RETRY_PAUSES_MS = [0, 1000, 2000, 4000, 8000];

/** The clock round trip with the shortest time so far, the one the offset comes from. */
interface RoundTrip {
  /** Milliseconds, on the page's clock. */
  duration: number;
  /** Engine time minus page time, in microseconds. */
  offset: number;
}

export class EngineSource implements InputSource {
  readonly kind = 'engine';

  readonly #now: () => number;
  #nextReqValue: number;
  #sink: InputSink | undefined;
  #core: Core | undefined;
  #stopped = false;
  /** Set once the source has failed, been refused or found an unknown major, for good. */
  #ended = false;
  #status: SourceStatus | undefined;
  /** Attaches since the last clock offset, and whether any attach has reached one. */
  #attempts = 0;
  #wasLive = false;

  /** One LineParser for the source's life: a same-session attach keeps what it knows. */
  readonly #parser = new LineParser();

  /** Counts attaches, so lines and timers from an earlier one are ignored. */
  #generation = 0;
  #attachReq = 0;
  #attachStart = 0;
  #attachTimer: ReturnType<typeof setTimeout> | undefined;
  /** True until the hello answering this attach arrives; every line before it is ignored. */
  #waitingForHello = true;
  #snapshotDone = false;
  /** Lines after the hello, held until the clock offset exists. */
  #held: EngineMessage[] = [];
  #fastest: RoundTrip | undefined;
  #offset: number | undefined;
  #clockWait: { req: number; done: (end?: number, t?: number) => void } | undefined;

  /** What has been delivered to the sink: the session its ids belong to, those ids, and the
   * latest page time delivered for each, where input may have gone missing after a lost line. */
  #session: string | undefined;
  readonly #devices = new Set<DeviceId>();
  readonly #lastTime = new Map<DeviceId, Micros>();
  /** The ids the current snapshot declared, until its ack; and the page time of its hello. */
  #declared: Set<DeviceId> | undefined;
  #snapshotTime: Micros = 0;

  /** Keyboard, rumble, light and trigger commands waiting for their ack, by req. */
  readonly #waits = new Map<number, (ok: boolean) => void>();

  /** The clock offset of the current attach, and half the round trip it came from. */
  clock: { offsetUs: number; uncertaintyUs: number } | undefined;

  constructor(options: EngineSourceOptions = {}) {
    this.#now = options.now ?? (() => performance.now());
    this.#nextReqValue = options.firstReq ?? crypto.getRandomValues(new Uint32Array(1))[0];
  }

  start(sink: InputSink): void {
    this.#sink = sink;
    this.#setStatus('starting');
    import('@tauri-apps/api/core').then(
      (core) => {
        if (this.#stopped) return;
        this.#core = core;
        this.#attach();
      },
      () => this.#fail('failed')
    );
  }

  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#generation++;
    this.#reset();
    this.#disconnectAll(this.#pageNow());
  }

  /**
   * Asks the engine for a device's full stream, every axis row as read, or its thinned one again,
   * for a panel that needs every sample. The device's next `device` line reaches the sink as
   * `changed`; an attach, after a restart or a lost line, resets every device to thinned, so a
   * panel that needs the full stream asks again then. Does nothing for a device this source does
   * not have, and a refusal changes nothing.
   */
  stream(device: DeviceId, stream: (typeof STREAMS)[number]): void {
    const core = this.#core;
    const prefix = `engine:${this.#session}:`;
    if (!core || !this.#devices.has(device) || !device.startsWith(prefix)) return;
    const id = Number(device.slice(prefix.length));
    const command: StreamCommand = { type: 'stream', req: this.#nextReq(), id, stream };
    core.invoke(ENGINE_SEND, { command }).catch(() => {
      // The engine is gone, or the host refused it: the device keeps the stream it has.
    });
  }

  /**
   * Turns the engine's keyboard capture on with a map, gives it a new one, or turns it off with
   * an empty map. The keyboard's device comes and goes with capture, as the engine's answer.
   * Resolves with whether the engine carried it out: false when it cannot capture keys, when the
   * host refused the command, or when no answer came in time.
   */
  keyboard(keys: KeyMap): Promise<boolean> {
    const req = this.#nextReq();
    return this.#send({ type: 'keyboard', req, keys });
  }

  /**
   * Rumbles a device the engine reads, both motors from 0 to 1, for `durationUs`, which the engine
   * ends itself; and with `triggers`, its trigger motors too, as an Xbox One or Series pad has,
   * each from 0 to 1, where its `caps.triggerRumble` says the engine can. Resolves with whether the
   * engine set the motors: false for a device it does not have or cannot rumble, when the host
   * refused the command, or when no answer came in time.
   */
  rumble(
    device: DeviceId,
    strong: number,
    weak: number,
    durationUs: number,
    triggers?: { left: number; right: number }
  ): Promise<boolean> {
    const id = this.#idOf(device);
    if (id === undefined) return Promise.resolve(false);
    const magnitude = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 65535);
    return this.#send({
      type: 'rumble',
      req: this.#nextReq(),
      id,
      strong: magnitude(strong),
      weak: magnitude(weak),
      ...(triggers && {
        leftTrigger: magnitude(triggers.left),
        rightTrigger: magnitude(triggers.right)
      }),
      durationUs: Math.round(Math.min(RUMBLE_MAX_US, Math.max(1, durationUs)))
    });
  }

  /**
   * Sets a device's light bar, red, green and blue from 0 to 255, its player lights, a bit each
   * from the left, with those that flash on a pad that flashes them, and its Home ring, a
   * brightness from 0 to 15, each where given, until set again, the engine exiting included.
   * Resolves as `rumble` does, and switches a pad as WebHID's `setLights` does.
   */
  setLights(device: DeviceId, lights: Lights): Promise<boolean> {
    const id = this.#idOf(device);
    const { light, players, flashing, home } = lights;
    if (id === undefined || (!light && players === undefined && home === undefined)) {
      return Promise.resolve(false);
    }
    return this.#send({
      type: 'light',
      req: this.#nextReq(),
      id,
      ...(light && { light: [...light] }),
      ...(players !== undefined && { players }),
      ...(players !== undefined && flashing && { flashing }),
      ...(home !== undefined && { home })
    });
  }

  /**
   * Plays a tone on a device's actuators, `side` at `hz` and `amplitude` thousandths of the most,
   * the other at rest, for `durationUs`, which the engine ends itself; an amplitude of 0 stops it.
   * Resolves as `rumble` does.
   */
  tone(
    device: DeviceId,
    side: ToneSide,
    hz: number,
    amplitude: number,
    durationUs: number
  ): Promise<boolean> {
    const id = this.#idOf(device);
    if (id === undefined) return Promise.resolve(false);
    const within = (value: number, low: number, high: number) =>
      Math.round(Math.min(high, Math.max(low, value)));
    return this.#send({
      type: 'tone',
      req: this.#nextReq(),
      id,
      side,
      hz: within(hz, TONE_LOWEST_HZ, TONE_HIGHEST_HZ),
      amplitude: within(amplitude, 0, TONE_MOST_AMPLITUDE),
      durationUs: within(durationUs, 1, RUMBLE_MAX_US)
    });
  }

  /**
   * Sets the effect on a device's left trigger, its right, or both, each its eleven bytes
   * (model/trigger-effects.ts), until set again; the engine sets them off before it exits. The same
   * effect on both goes as one command; two different ones as one each, and it resolves with
   * whether the engine took both. Resolves as `rumble` does otherwise.
   */
  async setTriggers(
    device: DeviceId,
    effects: Pick<OutputState, 'left' | 'right'>
  ): Promise<boolean> {
    const id = this.#idOf(device);
    if (id === undefined) return false;
    const hex = (bytes: Uint8Array) =>
      toHex(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const [left, right] = [effects.left && hex(effects.left), effects.right && hex(effects.right)];
    const sides: [TriggerCommand['side'], string][] =
      left && left === right
        ? [['both', left]]
        : [
            ...(left ? [['left', left] as [TriggerCommand['side'], string]] : []),
            ...(right ? [['right', right] as [TriggerCommand['side'], string]] : [])
          ];
    if (sides.length === 0) return false;
    const answers = await Promise.all(
      sides.map(([side, effect]) =>
        this.#send({ type: 'trigger', req: this.#nextReq(), id, side, effect })
      )
    );
    return answers.every(Boolean);
  }

  /** The engine's own id for a device this source has, from its `engine:<session>:<id>`. */
  #idOf(device: DeviceId): number | undefined {
    const prefix = `engine:${this.#session}:`;
    if (!this.#devices.has(device) || !device.startsWith(prefix)) return undefined;
    return Number(device.slice(prefix.length));
  }

  /** Sends a command answered by an ack, and resolves with whether it was ok. */
  #send(
    command: KeyboardCommand | RumbleCommand | LightCommand | TriggerCommand | ToneCommand
  ): Promise<boolean> {
    const core = this.#core;
    if (!core) return Promise.resolve(false);
    const { req } = command;
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer);
        this.#waits.delete(req);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), ANSWER_TIMEOUT_MS);
      this.#waits.set(req, done);
      core.invoke(ENGINE_SEND, { command }).catch(() => done(false));
    });
  }

  #nextReq(): number {
    const req = this.#nextReqValue;
    this.#nextReqValue = (req + 1) % 2 ** 32;
    return req;
  }

  #pageNow(): Micros {
    return Math.round(this.#now() * 1000);
  }

  #setStatus(status: SourceStatus): void {
    if (status === this.#status) return;
    this.#status = status;
    this.#sink?.status('engine', status);
  }

  /** Forgets everything about the attach in progress: its timers, clock and held lines. */
  #reset(): void {
    clearTimeout(this.#attachTimer);
    const wait = this.#clockWait;
    this.#clockWait = undefined;
    wait?.done();
    this.#held = [];
    this.#fastest = undefined;
    this.#offset = undefined;
  }

  /** Gives up on the stream the page has, ignoring every line still on its way, and attaches
   * again, after a pause when attaches have kept failing. */
  #reattach(): void {
    const generation = ++this.#generation;
    this.#reset();
    const pause = RETRY_PAUSES_MS[Math.min(this.#attempts, RETRY_PAUSES_MS.length) - 1] ?? 0;
    if (pause === 0) this.#attach();
    else {
      this.#attachTimer = setTimeout(() => {
        if (generation === this.#generation) this.#attach();
      }, pause);
    }
  }

  /** Asks the host for a fresh stream: a new Channel and a new req, whose snapshot replaces
   * whatever the page had. */
  #attach(): void {
    const core = this.#core;
    if (!core || this.#stopped) return;
    this.#attempts++;
    const generation = ++this.#generation;
    this.#reset();
    const req = this.#nextReq();
    this.#attachReq = req;
    this.#waitingForHello = true;
    this.#snapshotDone = false;

    const channel: Channel<string> = new core.Channel<string>((line) =>
      this.#line(generation, line)
    );
    const events: Channel<HostEvent> = new core.Channel<HostEvent>((event) => this.#event(event));
    // No hello and snapshot within the time an answer is allowed: try again. An engine that
    // stops answering after it was live has gone away, as far as the page can tell.
    this.#attachTimer = setTimeout(() => {
      if (generation !== this.#generation) return;
      if (this.#wasLive) this.#setStatus('restarting');
      this.#reattach();
    }, ANSWER_TIMEOUT_MS);

    this.#attachStart = this.#now();
    core.invoke(ENGINE_ATTACH, { channel, events, req }).catch((error: unknown) => {
      if (generation !== this.#generation) return;
      this.#fail(error === 'engine_unavailable' ? 'unavailable' : 'failed');
    });
  }

  #line(generation: number, line: string): void {
    if (generation !== this.#generation) return;
    const arrived = this.#now();
    const result = this.#parser.parse(line);

    if (result.kind === 'invalid') {
      // Whoever the line was for, an engine speaking another major cannot be read by this page.
      if (result.reason === 'unknown_major') this.#fail('incompatible');
      else if (!this.#waitingForHello) this.#reattach();
      return;
    }
    if (result.kind === 'skipped') {
      if (!this.#waitingForHello && result.missed > 0) this.#reattach();
      return;
    }

    const { message } = result;
    if (this.#waitingForHello) {
      // Lines for an earlier page, and hellos answering its attaches, are not ours.
      if (message.type === 'hello' && message.req === this.#attachReq) {
        this.#waitingForHello = false;
        // The hello carries the engine's time as it read the attach: the first round trip.
        this.#consider(this.#attachStart, arrived, message.t);
        this.#held.push(message);
      }
      return;
    }
    // A lost line, lost button changes, or a hello this page did not ask for leaves the page
    // unsure of what it has.
    if (
      result.missed > 0 ||
      (result.lost > 0 && message.type === 'batch') ||
      message.type === 'hello'
    ) {
      this.#reattach();
      return;
    }

    if (message.type === 'clock') {
      if (this.#clockWait?.req === message.req) this.#clockWait.done(arrived, message.t);
      return;
    }
    if (message.type === 'ack') {
      if (this.#clockWait?.req === message.req) {
        this.#clockWait.done();
        return;
      }
      if (message.req === this.#attachReq && !this.#snapshotDone) {
        this.#snapshotDone = true;
        clearTimeout(this.#attachTimer);
        this.#held.push(message);
        void this.#measureClock(generation);
        return;
      }
    }
    if (this.#offset === undefined) this.#held.push(message);
    else this.#deliver(message);
  }

  /** Host events are about the engine, not one attach, so an earlier attach's Channel counts
   * too: the host keeps sending on it until the next attach reaches it, such as while the source
   * pauses before attaching again. */
  #event(event: HostEvent): void {
    if (event.type === 'engine_exited') this.#fail('failed');
  }

  /** Stops reading, drops every device, and says why. Nothing restarts the source. */
  #fail(status: SourceStatus): void {
    if (this.#stopped || this.#ended) return;
    this.#ended = true;
    this.#generation++;
    this.#reset();
    this.#disconnectAll(this.#pageNow());
    this.#setStatus(status);
  }

  /** CLOCK_ROUND_TRIPS clocks, one at a time, then the offset from the fastest, and the held
   * lines delivered in order. */
  async #measureClock(generation: number): Promise<void> {
    for (let i = 0; i < CLOCK_ROUND_TRIPS; i++) {
      await this.#roundTrip();
      if (generation !== this.#generation) return;
    }
    // The attach's own round trip always counts, so there is a fastest.
    const fastest = this.#fastest!;
    this.#offset = fastest.offset;
    this.clock = {
      offsetUs: fastest.offset,
      uncertaintyUs: Math.round((fastest.duration * 1000) / 2)
    };
    this.#attempts = 0;
    this.#wasLive = true;
    const held = this.#held;
    this.#held = [];
    for (const message of held) this.#deliver(message);
    this.#setStatus('live');
  }

  #roundTrip(): Promise<void> {
    const core = this.#core!;
    return new Promise((resolve) => {
      const req = this.#nextReq();
      let settled = false;
      const done = (end?: number, t?: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.#clockWait?.req === req) this.#clockWait = undefined;
        if (end !== undefined && t !== undefined) this.#consider(start, end, t);
        resolve();
      };
      const command: ClockCommand = { type: 'clock', req };
      const timer = setTimeout(done, ANSWER_TIMEOUT_MS);
      this.#clockWait = { req, done };
      // Timed from just before the invoke to the Channel delivering the answer.
      const start = this.#now();
      core.invoke(ENGINE_SEND, { command }).catch(() => done());
    });
  }

  /** Keeps the round trip if it is the fastest yet. The engine read the command about halfway
   * through it, so the offset is its time minus the page time at the midpoint. */
  #consider(start: number, end: number, engineTime: number): void {
    const duration = end - start;
    if (this.#fastest && this.#fastest.duration <= duration) return;
    const midpoint = Math.round(((start + end) / 2) * 1000);
    this.#fastest = { duration, offset: engineTime - midpoint };
  }

  #deviceId(id: number): DeviceId {
    return `engine:${this.#session}:${id}`;
  }

  #disconnectAll(t: Micros): void {
    for (const id of this.#devices) this.#sink?.disconnected(id, t);
    this.#devices.clear();
    this.#lastTime.clear();
  }

  #forget(id: DeviceId): void {
    this.#devices.delete(id);
    this.#lastTime.delete(id);
  }

  /** Converts one line's engine times to page times and hands it to the sink. */
  #deliver(message: EngineMessage): void {
    const sink = this.#sink!;
    const offset = this.#offset!;
    switch (message.type) {
      case 'hello': {
        const t = message.t - offset;
        // A new session is a restarted engine: nothing from the old one exists any more.
        if (message.session !== this.#session) {
          this.#disconnectAll(t);
          this.#session = message.session;
        }
        this.#declared = new Set();
        this.#snapshotTime = t;
        break;
      }
      case 'device': {
        const id = this.#deviceId(message.id);
        const info: DeviceInfo = {
          id,
          source: 'engine',
          key: message.keyboard
            ? KEYBOARD_KEY
            : deviceKey(message.vendor, message.product, message.name),
          bus: message.bus,
          buttons: message.buttons,
          axes: message.axes,
          capabilities: message.caps,
          stream: message.stream
        };
        if (message.name !== undefined) info.name = message.name;
        if (message.hid !== undefined) info.hid = message.hid;
        if (message.keyboard) info.keyboard = true;
        if (message.touch !== undefined) info.touch = message.touch;
        if (message.motion !== undefined) info.motion = message.motion;
        if (message.battery !== undefined) info.battery = message.battery;
        if (message.playerLights !== undefined) info.playerLights = message.playerLights;
        if (message.capsense !== undefined) info.capsense = message.capsense;
        if (message.colours !== undefined) info.colours = message.colours;
        if (message.vendor !== undefined && message.product !== undefined) {
          info.vendor = message.vendor;
          info.product = message.product;
        }
        const state: DeviceState = {
          t: message.t - offset,
          held: message.state.held,
          axes: message.state.axes,
          changeCount: message.n
        };
        const { touch, motion, battery, playerLights, capsense } = message.state;
        if (touch !== undefined) state.touch = touch;
        if (motion !== undefined) state.motion = motion;
        if (battery !== undefined) state.battery = battery;
        if (playerLights !== undefined) state.playerLights = playerLights;
        if (capsense !== undefined) state.capsense = capsense;
        const known = this.#devices.has(id);
        // A snapshot declaring a device the page already has follows a stream that broke off: a
        // lost line, one that could not be read, or an attach that went unanswered. What happened
        // between the last line delivered and this state may be lost, button changes included.
        const from = this.#lastTime.get(id);
        if (known && this.#declared && from !== undefined && state.t > from) {
          sink.gap({ device: id, from, to: state.t, lost: 'all' });
        }
        this.#declared?.add(id);
        this.#lastTime.set(id, state.t);
        if (known) {
          sink.changed(info, state);
        } else {
          this.#devices.add(id);
          sink.connected(info, state);
        }
        break;
      }
      case 'ack': {
        this.#waits.get(message.req)?.(message.ok);
        // The end of the attach's snapshot: a device it left out went away while detached. When
        // it went is unknown, and whatever it did before then went with the lost lines.
        const declared = this.#declared;
        if (message.req !== this.#attachReq || !declared) break;
        for (const id of this.#devices) {
          if (!declared.has(id)) {
            const from = this.#lastTime.get(id);
            if (from !== undefined && from < this.#snapshotTime) {
              sink.gap({ device: id, from, to: this.#snapshotTime, lost: 'all' });
            }
            this.#forget(id);
            sink.disconnected(id, this.#snapshotTime);
          }
        }
        this.#declared = undefined;
        break;
      }
      case 'batch': {
        const device = this.#deviceId(message.id);
        if (!this.#devices.has(device)) break;
        // In place: the parsed arrays pass to the sink, which owns them from here.
        for (const change of message.b) change[0] -= offset;
        for (const row of message.a) row[0] -= offset;
        // Times never go back within each list, so each list's last is its latest.
        let latest = this.#lastTime.get(device)!;
        const lastChange = message.b.at(-1);
        const lastRow = message.a.at(-1);
        if (lastChange && lastChange[0] > latest) latest = lastChange[0];
        if (lastRow && lastRow[0] > latest) latest = lastRow[0];
        const input: InputBatch = {
          device,
          firstChange: message.n,
          buttons: message.b,
          axes: message.a
        };
        if (message.r) {
          input.reports = message.r.map(({ t, id, data }) => ({
            t: t - offset,
            id,
            data: fromHex(data)
          }));
          const lastReport = input.reports.at(-1);
          if (lastReport && lastReport.t > latest) latest = lastReport.t;
        }
        if (message.c) {
          for (const row of message.c) row[0] -= offset;
          input.touch = message.c;
          const last = message.c.at(-1);
          if (last && last[0] > latest) latest = last[0];
        }
        if (message.m) {
          for (const row of message.m) row[0] -= offset;
          input.motion = message.m;
          const last = message.m.at(-1);
          if (last && last[0] > latest) latest = last[0];
        }
        if (message.p) {
          const { t, level, status } = message.p;
          input.battery = { t: t - offset, level, status };
          if (input.battery.t > latest) latest = input.battery.t;
        }
        if (message.l) {
          const { t, lit, flashing } = message.l;
          input.playerLights = { t: t - offset, lit, flashing };
          if (input.playerLights.t > latest) latest = input.playerLights.t;
        }
        if (message.k) {
          input.capsense = message.k.map(([t, touched]): CapSenseRow => [t - offset, touched]);
          const last = input.capsense.at(-1);
          if (last && last[0] > latest) latest = last[0];
        }
        this.#lastTime.set(device, latest);
        sink.input(input);
        break;
      }
      case 'rate': {
        const device = this.#deviceId(message.id);
        if (!this.#devices.has(device)) break;
        sink.rate({
          device,
          t: message.t - offset,
          hz: message.hz,
          kind: message.kind,
          windowUs: message.windowUs
        });
        break;
      }
      case 'removed': {
        const device = this.#deviceId(message.id);
        if (!this.#devices.has(device)) break;
        this.#forget(device);
        sink.disconnected(device, message.t - offset);
        break;
      }
      case 'gap': {
        const device = this.#deviceId(message.id);
        if (!this.#devices.has(device)) break;
        const to = message.to - offset;
        this.#lastTime.set(device, Math.max(this.#lastTime.get(device)!, to));
        sink.gap({ device, from: message.from - offset, to, lost: 'axes' });
        break;
      }
      // Log lines are for the log file and "Copy details", which come later; clock answers were
      // used as they arrived. Whether the engine captures keys shows in its keyboard's device,
      // which comes and goes with capture while the page is attached.
      case 'log':
      case 'clock':
      case 'keyboard':
        break;
    }
  }
}

/** The root layout makes one EngineSource, started only inside the app, and the Raw tab reads it
 * from here to ask for a pad's full stream. */
export const [getEngine, setEngine] = createContext<EngineSource>();
