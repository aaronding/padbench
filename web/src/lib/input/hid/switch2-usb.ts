// Sets Switch 2 Pro Controllers up through WebUSB, for WebHID's reader (docs/plan.md, The Switch 2
// Pro Controller). A pad of the model sends nothing through WebHID until the setup's requests,
// written to its second interface's bulk endpoints (switch2-setup.ts), set it up; WebUSB reaches
// them once the player approves the pad in WebUSB's picker, from a click on the page. The reader
// tells this which pads of the model it opens, when each first reports and when each goes, and
// this sets up each that stays silent and says how its setup stands, which the page shows, and
// gives the reader the sticks' calibration the setup read, which the pad is declared with.
//
// A pad WebHID opens is watched for a tenth of a second: one that reports needs no setup. One that
// stays silent is set up through the first approved pad of the model not set up or tried since the
// reader started, one setup at a time: opened, its configuration chosen where it has none,
// interface 1 claimed and its bulk endpoints found; then the setup's requests, the replies taken a
// packet at a time; then the pad closed, which releases interface 1, so another program can reach
// it. The pad that reports while the setup runs, or within a second of its last request, takes its
// outcome, and the sticks' calibration its reads gave, as its first report comes and again once the
// setup ends, should more have been read since; where none does, each pad that waited through it
// is told it brought no report, and one that failed, where it failed. A setup that brought no
// report, or failed, is not tried again until the page asks: once WebUSB's picker approves a pad,
// or the player asks to try again. A pad that reports as it is watched was set up already, by an
// earlier visit or another program, and gets the setup's reads alone, which find its sticks'
// calibration, as the setup's would: only while it is the one pad of the model WebHID reads and
// WebUSB has approved one, so the two are the same pad, since WebHID gives nothing to tell which of
// two pads through WebUSB a pad is. Reads that fail at a call are written once more a second later
// before they are said to have failed, since what held the pad may have let it go by then, as
// another tab setting its lights does, or the pad coming back as the computer wakes.
//
// A pad set up here, or whose memory was read alone, is known through WebUSB from then on, and its
// player lights are set through it, by their command alone, written as a setup's requests are:
// after any run under way, the latest asked of each pad, the pad opened, claimed, written to and
// closed again. Any other pad's are not set, since nothing tells which pad through WebUSB it is.

import type { DeviceId, Micros } from '../contract';
import type { AxisRange } from './formats';
import {
  PACKET,
  READS,
  REQUESTS,
  SETUP_INTERFACE,
  Switch2Setup,
  lightsRequest,
  sticksFrom,
  type ReadState,
  type SetupFailure,
  type SetupState
} from './switch2-setup';
import { isSwitch2Pro } from './switch2pro';
import type { USB, USBConnectionEvent, USBDevice, USBInTransferResult } from './webusb-types';

/** How long a pad WebHID opens is watched for its reports before it is set up, in milliseconds. */
const LOOK_MS = 100;

/** How long after its reads alone failed at a call a pad's are written once more, before they are
 * said to have failed, in milliseconds. */
const READS_AGAIN_MS = 1000;

/** What the setup asks of the reader: the time, in microseconds of page time; where to say how a
 * pad's setup stands, or that the pad is gone; where to give a pad the sticks' calibration its
 * setup read, each axis's range, leftx, lefty, rightx and righty; and where to say that a pad's
 * player lights can be set from now on. */
export interface SetupHooks {
  now(): Micros;
  tell(device: DeviceId, state: SetupState | undefined): void;
  calibrate(device: DeviceId, sticks: readonly AxisRange[]): void;
  reach(device: DeviceId): void;
}

/** A pad of the model WebHID reads: its look while it is watched, whether it has reported, its
 * setup's state as last told, and whether its memory has been read alone, set up already; and,
 * once its reads failed at a call and wait to be written once more, the wait. */
interface Pad {
  look: ReturnType<typeof setTimeout> | undefined;
  heard: boolean;
  state: SetupState;
  read: boolean;
  again: ReturnType<typeof setTimeout> | undefined;
  /** Whether the reads under way, or the latest, are that second try. */
  retried: boolean;
}

/** What a run writes: the setup's requests; its reads alone, to a pad set up already; or the
 * command that sets a pad's player lights. */
type RunKind = 'setup' | 'reads' | 'lights';

/** Player lights asked of a pad and not yet written: the latest asked, and what waits to know
 * whether the pad took them. */
interface Asked {
  lit: number;
  readonly took: ((took: boolean) => void)[];
}

/** A run under way: the pad through WebUSB, what it writes and the step machine; the pads waiting
 * through WebHID as it ran, and the one that reported, once one has, and how many reads had
 * answered when it was last given the sticks' calibration; for lights, what waits to know whether
 * the pad took them; interface 1's bulk endpoints, once it has them, after which it writes; the
 * writes under way; when it asks to be driven again, and the timer for it; and whether the pad is
 * closed and the run over. */
interface Run {
  readonly device: USBDevice;
  readonly kind: RunKind;
  readonly setup: Switch2Setup;
  readonly waiting: Set<DeviceId>;
  reported: DeviceId | undefined;
  calibratedFrom: number;
  readonly took: ((took: boolean) => void)[];
  in: number;
  out: number;
  ready: boolean;
  writing: Promise<unknown>;
  wake: number | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  closed: Promise<void> | undefined;
  ended: boolean;
}

/** A step of the setup that failed: where, the WebUSB call, and the browser's error. */
interface Failure {
  at: SetupFailure;
  call: string;
  error: string;
}

/** A browser's error as it names it, as "NetworkError: Unable to claim interface.". */
function describe(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('name' in error)) return String(error);
  const { name, message } = error as { name: unknown; message?: unknown };
  return message ? `${String(name)}: ${String(message)}` : String(name);
}

/** Runs a WebUSB call of the setup's, and gives how it failed, where it did. */
async function attempt(
  at: SetupFailure,
  name: string,
  run: () => Promise<void>
): Promise<Failure | undefined> {
  try {
    await run();
    return undefined;
  } catch (error) {
    return { at, call: name, error: describe(error) };
  }
}

/** Interface 1's bulk endpoints, in and out, by number, as the pad's configuration gives them. */
function bulkEndpoints(device: USBDevice): { in: number; out: number } | undefined {
  const setup = device.configuration?.interfaces.find((i) => i.interfaceNumber === SETUP_INTERFACE);
  const endpoints = setup?.alternate.endpoints ?? [];
  const bulk = (direction: 'in' | 'out') =>
    endpoints.find((e) => e.type === 'bulk' && e.direction === direction)?.endpointNumber;
  const [input, output] = [bulk('in'), bulk('out')];
  return input === undefined || output === undefined ? undefined : { in: input, out: output };
}

export class Switch2Usb {
  readonly #usb: USB | undefined;
  readonly #hooks: SetupHooks;
  readonly #pads = new Map<DeviceId, Pad>();
  /** The pads through WebUSB whose setup made a pad report, which are not set up again; and those
   * whose setup failed or brought no report, which are tried again only when the page asks. */
  readonly #used = new Set<USBDevice>();
  readonly #tried = new Set<USBDevice>();
  /** The pad through WebUSB each pad the reader reads is, where that is known: one set up here, or
   * whose memory was read alone; and the player lights asked of each, not yet written. */
  readonly #paired = new Map<DeviceId, USBDevice>();
  readonly #asked = new Map<DeviceId, Asked>();
  #run: Run | undefined;
  /** Whether WebUSB is being asked for its approved pads, and whether to ask again once it
   * answers, since a pad may have been approved meanwhile. */
  #finding = false;
  #again = false;
  #stopped = false;

  /** `usb` is the reader's own scope's WebUSB, where it has one. */
  constructor(usb: USB | undefined, hooks: SetupHooks) {
    this.#usb = usb;
    this.#hooks = hooks;
  }

  start(): void {
    this.#usb?.addEventListener('connect', this.#onConnect);
    this.#usb?.addEventListener('disconnect', this.#onDisconnect);
  }

  /** Stops setting pads up, and resolves once a pad a setup had open is closed. */
  stop(): Promise<void> {
    this.#stopped = true;
    this.#usb?.removeEventListener('connect', this.#onConnect);
    this.#usb?.removeEventListener('disconnect', this.#onDisconnect);
    for (const pad of this.#pads.values()) {
      clearTimeout(pad.look);
      clearTimeout(pad.again);
    }
    for (const { took } of this.#asked.values()) for (const resolve of took) resolve(false);
    this.#asked.clear();
    const run = this.#run;
    this.#run = undefined;
    if (!run) return Promise.resolve();
    run.ended = true;
    clearTimeout(run.timer);
    for (const resolve of run.took) resolve(false);
    return this.#close(run);
  }

  /** A pad of the model WebHID opened: watched for a moment, then set up where it stays silent. */
  opened(id: DeviceId): void {
    if (this.#stopped) return;
    const pad: Pad = {
      look: undefined,
      heard: false,
      state: { phase: 'looking' },
      read: false,
      again: undefined,
      retried: false
    };
    this.#pads.set(id, pad);
    this.#hooks.tell(id, pad.state);
    pad.look = setTimeout(() => {
      pad.look = undefined;
      if (pad.heard) return;
      const run = this.#run;
      // The setup under way may be this pad's own.
      if (run && !run.ended) {
        run.waiting.add(id);
        this.#set(id, pad, { phase: 'running' });
      } else void this.#next();
    }, LOOK_MS);
  }

  /** A pad of the model sent a report at `t`: the first says it needs no setup, and has its
   * memory read alone where it can, or says that the setup under way took. */
  heard(id: DeviceId, t: Micros): void {
    const pad = this.#pads.get(id);
    if (!pad || pad.heard) return;
    pad.heard = true;
    clearTimeout(pad.look);
    pad.look = undefined;
    const run = this.#run;
    if (run && !run.ended && run.waiting.has(id) && run.reported === undefined) {
      run.reported = id;
      run.setup.heard(t);
      // Before the reader reads the report, so it is declared with the sticks' calibration, and
      // with player lights it can set.
      this.#pair(id, run.device);
      this.#calibrate(run);
      this.#drive(run);
      return;
    }
    this.#set(id, pad, { phase: 'reporting' });
    void this.#next();
  }

  /** A pad of the model went, or the reader let it go. */
  closed(id: DeviceId): void {
    const pad = this.#pads.get(id);
    if (!pad) return;
    clearTimeout(pad.look);
    clearTimeout(pad.again);
    this.#pads.delete(id);
    this.#paired.delete(id);
    for (const resolve of this.#asked.get(id)?.took ?? []) resolve(false);
    this.#asked.delete(id);
    this.#run?.waiting.delete(id);
    this.#hooks.tell(id, undefined);
  }

  /** Sets up again the pads waiting, through every pad of the model WebUSB has approved, those
   * whose setup failed or brought no report among them, and reads again the memory of a pad set up
   * already whose reads failed: as the page asks once its picker approves a pad, or the player asks
   * to try again. */
  retry(): void {
    this.#tried.clear();
    for (const pad of this.#pads.values()) {
      if (pad.state.phase === 'reporting' && pad.state.read?.phase === 'failed') pad.read = false;
    }
    void this.#next();
  }

  /** Whether a pad's player lights can be set: whether the pad through WebUSB it is is known, as
   * one set up here, or whose memory was read alone. */
  reaches(id: DeviceId): boolean {
    return this.#paired.has(id);
  }

  /** Sets a pad's player lights, those lit in `lit`, a bit each from the left, through the pad
   * through WebUSB it is, and resolves with whether the pad took them: at once with false where
   * that pad is not known. After any run under way; asked again before they are written, it writes
   * the latest, and every ask resolves with how that went. */
  lights(id: DeviceId, lit: number): Promise<boolean> {
    if (this.#stopped || !this.#paired.has(id)) return Promise.resolve(false);
    return new Promise((took) => {
      const asked = this.#asked.get(id);
      if (asked) {
        asked.lit = lit;
        asked.took.push(took);
      } else this.#asked.set(id, { lit, took: [took] });
      void this.#next();
    });
  }

  readonly #onConnect = (): void => void this.#next();

  readonly #onDisconnect = (event: Event): void => {
    const { device } = event as USBConnectionEvent;
    this.#used.delete(device);
    this.#tried.delete(device);
    for (const [id, paired] of this.#paired) if (paired === device) this.#paired.delete(id);
  };

  /** The pads waiting for a setup: silent past their look. */
  #waiting(): DeviceId[] {
    return [...this.#pads].filter(([, pad]) => !pad.heard && !pad.look).map(([id]) => id);
  }

  /** The pad whose memory is to be read alone: the one pad of the model WebHID reads, reporting
   * with no setup of padbench's, set up already, and not read yet. */
  #unread(): DeviceId | undefined {
    if (this.#pads.size !== 1) return undefined;
    const [[id, pad]] = this.#pads;
    return pad.heard && pad.state.phase === 'reporting' && !pad.read ? id : undefined;
  }

  #set(id: DeviceId, pad: Pad, state: SetupState): void {
    pad.state = state;
    this.#hooks.tell(id, state);
  }

  /** Keeps that `device` is the pad the reader reads as `id`, whose player lights can be set
   * through it from now on. */
  #pair(id: DeviceId, device: USBDevice): void {
    if (this.#paired.get(id) === device) return;
    this.#paired.set(id, device);
    this.#hooks.reach(id);
  }

  /**
   * Writes the player lights asked of a pad, where any were; otherwise sets the pads waiting up,
   * through the first pad of the model WebUSB has approved that was not set up or tried; where none
   * is left, each waits for WebUSB's approval, or, where approved pads were tried, keeps how its
   * latest setup went. With none waiting, reads the memory of a pad set up already alone, where it
   * can.
   */
  async #next(): Promise<void> {
    if (this.#stopped || this.#run || this.#writeLights()) return;
    if (this.#finding) {
      this.#again = true;
      return;
    }
    if (this.#waiting().length === 0 && this.#unread() === undefined) return;
    this.#finding = true;
    let devices: USBDevice[] | undefined;
    try {
      devices = await this.#usb?.getDevices();
    } catch {
      // A permissions policy can forbid WebUSB where it allows WebHID.
      devices = undefined;
    }
    this.#finding = false;
    if (this.#stopped || this.#run) return;
    if (this.#again) {
      this.#again = false;
      return this.#next();
    }
    const waiting = this.#waiting();
    if (waiting.length === 0) return this.#readAlone(devices);
    if (!devices) {
      for (const id of waiting) this.#set(id, this.#pads.get(id)!, { phase: 'unavailable' });
      return;
    }
    const approved = devices.filter((d) => isSwitch2Pro(d.vendorId, d.productId));
    const device = approved.find((d) => !this.#used.has(d) && !this.#tried.has(d));
    if (device) return this.#open(device, waiting, 'setup');
    for (const id of waiting) {
      const pad = this.#pads.get(id)!;
      const over = pad.state.phase === 'failed' || pad.state.phase === 'done';
      if (approved.length === 0 || !over) this.#set(id, pad, { phase: 'approval' });
    }
  }

  /** Reads the memory of the pad set up already alone, through the one pad of the model WebUSB has
   * approved; nothing where this browser has no WebUSB, or it approved none or more than one. */
  #readAlone(devices: USBDevice[] | undefined): void {
    const id = this.#unread();
    const approved = devices?.filter((d) => isSwitch2Pro(d.vendorId, d.productId)) ?? [];
    if (id === undefined || approved.length !== 1) return;
    this.#pads.get(id)!.read = true;
    void this.#open(approved[0], [id], 'reads');
  }

  /** Writes the player lights asked of the first pad that has some, through the pad through WebUSB
   * it is, and says whether it started; those asked of a pad no longer known are not taken. */
  #writeLights(): boolean {
    for (const [id, asked] of this.#asked) {
      this.#asked.delete(id);
      const device = this.#paired.get(id);
      if (device) {
        void this.#open(device, [id], 'lights', asked);
        return true;
      }
      for (const resolve of asked.took) resolve(false);
    }
    return false;
  }

  /** Sets the pads waiting up through `device`, or, of the one set up already, reads its memory
   * alone or writes the player lights `asked` of it: opens it and claims interface 1, then drives
   * the run's requests while it takes the replies. */
  async #open(device: USBDevice, waiting: DeviceId[], kind: RunKind, asked?: Asked): Promise<void> {
    const requests =
      kind === 'setup' ? REQUESTS : kind === 'reads' ? READS : [lightsRequest(asked!.lit)];
    const run: Run = {
      device,
      kind,
      setup: new Switch2Setup(requests),
      waiting: new Set(waiting),
      // A pad set up already reports, before the reads or the lights.
      reported: kind === 'setup' ? undefined : waiting[0],
      calibratedFrom: 0,
      took: asked?.took ?? [],
      in: 0,
      out: 0,
      ready: false,
      writing: Promise.resolve(),
      wake: undefined,
      timer: undefined,
      closed: undefined,
      ended: false
    };
    this.#run = run;
    if (kind === 'setup') {
      for (const id of waiting) this.#set(id, this.#pads.get(id)!, { phase: 'running' });
    } else run.setup.heard(this.#hooks.now());
    if (kind === 'reads') {
      const read: ReadState = { phase: 'running' };
      this.#set(waiting[0], this.#pads.get(waiting[0])!, { phase: 'reporting', read });
    }
    let failure = device.opened ? undefined : await attempt('open', 'open()', () => device.open());
    if (!failure && !device.configuration) {
      failure = await attempt('configuration', 'selectConfiguration(1)', () =>
        device.selectConfiguration(1)
      );
    }
    if (!failure) {
      failure = await attempt('claim', `claimInterface(${SETUP_INTERFACE})`, () =>
        device.claimInterface(SETUP_INTERFACE)
      );
    }
    const ends = failure ? undefined : bulkEndpoints(device);
    if (!ends) return this.#end(run, failure ?? { at: 'endpoints', call: '', error: '' });
    // Stopped while it opened, which closed it.
    if (run.ended) return;
    run.in = ends.in;
    run.out = ends.out;
    run.ready = true;
    void this.#receive(run);
    this.#drive(run);
  }

  /** Takes what the pad sends on its bulk IN endpoint, a packet at a time, until it is closed. */
  async #receive(run: Run): Promise<void> {
    const name = `transferIn(${run.in})`;
    while (!run.closed) {
      let result: USBInTransferResult;
      try {
        result = await run.device.transferIn(run.in, PACKET);
      } catch (error) {
        if (!run.closed) this.#end(run, { at: 'transfer', call: name, error: describe(error) });
        return;
      }
      if (run.closed) return;
      if (result.status !== 'ok') {
        return this.#end(run, { at: 'transfer', call: name, error: result.status });
      }
      if (result.data) run.setup.take(result.data);
      this.#drive(run);
    }
  }

  /** Takes the setup as far as it goes now: writes each request it asks for, closes the pad once
   * every request is settled, and asks again when it says. */
  #drive(run: Run): void {
    if (run.ended || !run.ready) return;
    const t = this.#hooks.now();
    let step = run.setup.advance(t);
    while (step.write) {
      this.#write(run, step.write);
      step = run.setup.advance(t);
    }
    if (run.setup.written && !run.closed) void this.#close(run);
    if (run.setup.over) return this.#end(run);
    if (step.wake === run.wake) return;
    clearTimeout(run.timer);
    run.wake = step.wake;
    run.timer =
      step.wake === undefined
        ? undefined
        : setTimeout(
            () => {
              run.wake = run.timer = undefined;
              this.#drive(run);
            },
            Math.max(0, (step.wake - t) / 1000)
          );
  }

  /** Writes a request on the bulk OUT endpoint, after any write under way. */
  #write(run: Run, data: Uint8Array<ArrayBuffer>): void {
    const { device, out } = run;
    const name = `transferOut(${out})`;
    run.writing = run.writing
      .then(() => (run.closed ? undefined : device.transferOut(out, data)))
      .then(
        (result) => {
          if (result && result.status !== 'ok' && !run.closed) {
            this.#end(run, { at: 'transfer', call: name, error: result.status });
          }
        },
        (error) => {
          if (!run.closed) this.#end(run, { at: 'transfer', call: name, error: describe(error) });
        }
      );
  }

  /** Gives the pad that reported the sticks' calibration the setup's reads gave, where they gave
   * one, unless it has it already from as many reads. */
  #calibrate(run: Run): void {
    const read = run.setup.memory.size;
    if (run.reported === undefined || read === run.calibratedFrom) return;
    const sticks = sticksFrom(run.setup.memory);
    if (!sticks) return;
    run.calibratedFrom = read;
    this.#hooks.calibrate(run.reported, sticks);
  }

  /** Closes the pad, which ends its transfers and releases interface 1; the setup stays with it. */
  #close(run: Run): Promise<void> {
    run.closed ??= run.device.close().catch(() => {});
    return run.closed;
  }

  /**
   * Ends a run: closes the pad, and says how it went. Lights say whether the pad answered them.
   * Reads alone say how they went to the pad they read, which keeps reporting, and which, read, is
   * known through WebUSB from then on; but reads that failed at a call, the first time, are
   * written once more a second later, the pad being read meanwhile, and only how that goes is
   * said. A setup says how it went to the pads that waited through it: the pad that reported takes
   * its outcome; where none did, each takes it, or where it failed. A pad through WebUSB that made
   * one report is not set up again; one that did not is tried again only when the page asks. Then
   * the next run, if any, starts.
   */
  #end(run: Run, failure?: Failure): void {
    if (run.ended) return;
    run.ended = true;
    clearTimeout(run.timer);
    void this.#close(run);
    if (this.#run === run) this.#run = undefined;
    if (run.kind === 'lights') {
      const { answered, requests } = run.setup.outcome;
      for (const resolve of run.took) resolve(!failure && answered === requests);
      void this.#next();
      return;
    }
    this.#calibrate(run);
    if (run.kind === 'reads') {
      const id = run.reported!;
      const pad = this.#pads.get(id);
      if (pad && failure && failure.at !== 'endpoints' && !pad.retried) {
        // What held the pad may have let it go by then.
        pad.retried = true;
        pad.again = setTimeout(() => {
          pad.again = undefined;
          pad.read = false;
          void this.#next();
        }, READS_AGAIN_MS);
      } else if (pad) {
        pad.retried = false;
        const read: ReadState = failure
          ? { phase: 'failed', ...failure }
          : { phase: 'done', outcome: run.setup.outcome };
        this.#set(id, pad, { phase: 'reporting', read });
        if (!failure) this.#pair(id, run.device);
      }
      void this.#next();
      return;
    }
    (run.reported === undefined ? this.#tried : this.#used).add(run.device);
    const outcome: SetupState = { phase: 'done', outcome: run.setup.outcome };
    for (const id of run.waiting) {
      const pad = this.#pads.get(id);
      if (!pad) continue;
      if (id === run.reported) this.#set(id, pad, outcome);
      // Another pad reported: this one waits for a setup of its own.
      else if (run.reported === undefined) {
        this.#set(id, pad, failure ? { phase: 'failed', ...failure } : outcome);
      }
    }
    void this.#next();
  }
}
