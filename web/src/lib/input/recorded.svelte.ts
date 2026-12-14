// The recorded source: plays back a recording (recording.ts) as though its pad were read again,
// through the source it was recorded through, as far as the screen goes. Each line passes the
// same line parser the engine's do, as it comes due, and every time is moved onto the page's
// clock, so each panel measures the pad as it did when it was read. A recording takes no writes
// and is never linked to a pad read now. See docs/plan.md, Recordings.

import { createContext } from 'svelte';
import {
  KEYBOARD_KEY,
  WRITES,
  deviceKey,
  type Capabilities,
  type DeviceId,
  type DeviceInfo,
  type DeviceState,
  type EngineMessage,
  type InputBatch,
  type InputSink,
  type InputSource,
  type Micros
} from './contract';
import type { ControlMap } from './control-map';
import { fromHex } from './hex';
import { LineParser } from './lines';
import {
  readHeader,
  recordingFieldsProblem,
  type RecordedDeviceMessage,
  type RecordedGapMessage,
  type RecordingHeader,
  type Refusal
} from './recording';

/** Every write a source may say it can make, as a recording says it: `none`. */
const NO_WRITES = Object.fromEntries(WRITES.map((write) => [write, 'none'])) as Readonly<
  Record<(typeof WRITES)[number], 'none'>
>;

/** A pad's capabilities as its recording declares them: as the source it was recorded through
 * declared them, but taking no writes. */
export function playedBack(caps: Capabilities): Capabilities {
  return { ...caps, ...NO_WRITES };
}

/** The recording open, as the stage's notice says it: playing, ended, stopped at a damaged line,
 * after `atUs` of it, or refused, as no recording this padbench can play. */
export type Playback =
  | { name: string; state: 'playing' | 'ended' }
  | { name: string; state: 'damaged'; atUs: Micros }
  | { name: string; state: 'refused'; refusal: Refusal };

export interface RecordedSourceOptions {
  /** Page time in milliseconds, as `performance.now()` gives it. Tests pass their own clock. */
  now?: () => number;
}

/** A line due to play: its message, and when, in page time. */
interface Due {
  message: EngineMessage;
  at: Micros;
}

/** What playing a device needs of its declaration: its id on the page, and the scale its axes
 * were recorded at. */
interface Played {
  id: DeviceId;
  scale: number;
}

export class RecordedSource implements InputSource {
  readonly kind = 'recorded';

  /** The recording open, or the file refused, which the stage's notice says. */
  playback: Playback | undefined = $state.raw();
  /** The details of the pad the open recording holds, where it was saved with them, which its
   * Controller tab shows. */
  details: string | undefined = $state.raw();
  /** The map that named the pad's numbered controls where it was recorded, which names them as it
   * plays back. */
  map: ControlMap | undefined = $state.raw();

  readonly #now: () => number;
  #sink: InputSink | undefined;
  #stopped = false;
  /** Counts the recordings opened, so no two give a pad the same id. */
  #opened = 0;
  #header: RecordingHeader | undefined;
  #lines: string[] = [];
  #next = 0;
  #parser = new LineParser();
  /** What moves the recording's times onto the page's clock. */
  #shift = 0;
  /** The latest time played, on the recording's clock, which no later line plays before. */
  #latest = 0;
  #due: Due | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The recording's devices by their ids in its lines. Not reactive: `playback` is what shows. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #devices = new Map<number, Played>();

  constructor(options: RecordedSourceOptions = {}) {
    this.#now = options.now ?? (() => performance.now());
  }

  start(sink: InputSink): void {
    this.#sink = sink;
  }

  stop(): void {
    this.close();
    this.#stopped = true;
  }

  /**
   * Plays a recording, given as the file's text and name, in place of any open. A file that is
   * no recording this padbench can play is refused, and says why.
   */
  open(text: string, name: string): void {
    if (!this.#sink || this.#stopped) return;
    this.close();
    const lines = text.split('\n');
    const header = readHeader(lines[0] ?? '');
    if (typeof header === 'string') {
      this.playback = { name, state: 'refused', refusal: header };
      return;
    }
    this.#opened++;
    this.#header = header;
    this.#lines = lines;
    this.#next = 1;
    this.#parser = new LineParser();
    // The lines that follow are an engine's after its hello, which the header stands for.
    this.#parser.parse(
      JSON.stringify({
        type: 'hello',
        seq: 0,
        req: 0,
        session: `recording-${this.#opened}`,
        protocol: header.protocol,
        engine: '',
        t: 0,
        keyboard: false
      })
    );
    this.#shift = this.#pageNow() - header.t;
    this.#latest = 0;
    this.details = header.details;
    this.map = header.map;
    this.playback = { name, state: 'playing' };
    this.#play();
  }

  /** Takes the open recording's pads away, or forgets a file refused. */
  close(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#due = undefined;
    this.#lines = [];
    this.#header = undefined;
    const t = this.#pageNow();
    for (const { id } of this.#devices.values()) this.#sink?.disconnected(id, t);
    this.#devices.clear();
    this.details = undefined;
    this.map = undefined;
    this.playback = undefined;
  }

  #pageNow(): Micros {
    return Math.round(this.#now() * 1000);
  }

  /** Plays every line that is due, then waits for the next. */
  #play = (): void => {
    this.#timer = undefined;
    const now = this.#pageNow();
    for (;;) {
      const due = this.#due ?? this.#read();
      if (!due) return;
      if (due.at > now) {
        this.#due = due;
        this.#timer = setTimeout(this.#play, Math.ceil((due.at - now) / 1000));
        return;
      }
      this.#due = undefined;
      this.#deliver(due.message);
    }
  };

  /** The next line to play, checked; or none, once the recording has ended or a line is
   * damaged, which `playback` then says. */
  #read(): Due | undefined {
    const playback = this.playback;
    if (!playback || playback.state !== 'playing') return undefined;
    while (this.#next < this.#lines.length) {
      const index = this.#next++;
      const line = this.#lines[index];
      // The file ends with a newline, so the last piece after splitting is empty.
      if (line === '' && index === this.#lines.length - 1) break;
      const result = this.#parser.parse(line);
      if (result.kind === 'skipped' && result.missed === 0) continue;
      if (result.kind !== 'message' || result.missed > 0) return this.#damaged();
      const { message } = result;
      // Only lost lines put a batch ahead of the changes seen. A device line may be: the engine's
      // snapshot after it attached again, which a gap that lost everything comes before.
      if (result.lost > 0 && message.type === 'batch') return this.#damaged();
      if (['log', 'ack', 'clock', 'keyboard'].includes(message.type)) continue;
      if (message.type === 'hello') return this.#damaged();
      if (
        recordingFieldsProblem(message as unknown as Record<string, unknown> & { type: string })
      ) {
        return this.#damaged();
      }
      this.#latest = Math.max(this.#latest, timeOf(message) ?? this.#latest);
      return { message, at: this.#latest + this.#shift };
    }
    this.playback = { name: playback.name, state: 'ended' };
    return undefined;
  }

  #damaged(): undefined {
    const playback = this.playback;
    if (playback) {
      const atUs = Math.max(0, this.#latest - (this.#header?.t ?? 0));
      this.playback = { name: playback.name, state: 'damaged', atUs };
    }
    return undefined;
  }

  /** Hands one line to the sink, its times moved onto the page's clock. */
  #deliver(message: EngineMessage): void {
    const sink = this.#sink!;
    const shift = this.#shift;
    switch (message.type) {
      case 'device': {
        const line = message as RecordedDeviceMessage;
        const scale = line.scale ?? 1;
        const known = this.#devices.get(line.id);
        const id = known?.id ?? `recorded:${this.#opened}:${line.id}`;
        this.#devices.set(line.id, { id, scale });
        const info = this.#info(id, line, scale);
        const state: DeviceState = {
          t: line.t + shift,
          held: line.state.held,
          axes: line.state.axes.map((value) => value / scale),
          changeCount: line.n
        };
        if (line.state.touch) state.touch = line.state.touch;
        if (line.state.motion) state.motion = line.state.motion;
        if (line.state.battery) state.battery = line.state.battery;
        if (line.state.playerLights) state.playerLights = line.state.playerLights;
        if (line.state.capsense !== undefined) state.capsense = line.state.capsense;
        if (known) sink.changed(info, state);
        else sink.connected(info, state);
        break;
      }
      case 'batch': {
        const played = this.#devices.get(message.id);
        if (!played) break;
        const { scale } = played;
        for (const change of message.b) change[0] += shift;
        for (const row of message.a) {
          row[0] += shift;
          if (scale !== 1) for (let i = 1; i < row.length; i++) row[i] /= scale;
        }
        const batch: InputBatch = {
          device: played.id,
          firstChange: message.n,
          buttons: message.b,
          axes: message.a
        };
        if (message.r) {
          batch.reports = message.r.map(({ t, id, data }) => ({
            t: t + shift,
            id,
            data: fromHex(data)
          }));
        }
        if (message.c) {
          for (const row of message.c) row[0] += shift;
          batch.touch = message.c;
        }
        if (message.m) {
          for (const row of message.m) row[0] += shift;
          batch.motion = message.m;
        }
        if (message.p) batch.battery = { ...message.p, t: message.p.t + shift };
        if (message.l) batch.playerLights = { ...message.l, t: message.l.t + shift };
        if (message.k) batch.capsense = message.k.map(([t, touched]) => [t + shift, touched]);
        sink.input(batch);
        break;
      }
      case 'rate': {
        const played = this.#devices.get(message.id);
        if (!played) break;
        const { t, hz, kind, windowUs } = message;
        sink.rate({ device: played.id, t: t + shift, hz, kind, windowUs });
        break;
      }
      case 'gap': {
        const played = this.#devices.get(message.id);
        if (!played) break;
        const line = message as RecordedGapMessage;
        sink.gap({
          device: played.id,
          from: line.from + shift,
          to: line.to + shift,
          lost: line.lost ?? 'axes',
          ...(line.cause && { cause: line.cause })
        });
        break;
      }
      case 'removed': {
        const played = this.#devices.get(message.id);
        if (!played) break;
        this.#devices.delete(message.id);
        sink.disconnected(played.id, message.t + shift);
        break;
      }
    }
  }

  /** A device as the source it was recorded through declared it, its axes at their own scale
   * again, saying it plays from this recording, and that it takes no writes. */
  #info(id: DeviceId, line: RecordedDeviceMessage, scale: number): DeviceInfo {
    const header = this.#header!;
    const info: DeviceInfo = {
      id,
      source: header.source,
      key: line.keyboard ? KEYBOARD_KEY : deviceKey(line.vendor, line.product, line.name),
      bus: line.bus,
      buttons: line.buttons,
      axes:
        scale === 1
          ? line.axes
          : line.axes.map((axis) => ({
              ...axis,
              min: axis.min / scale,
              max: axis.max / scale,
              center: axis.center / scale
            })),
      capabilities: playedBack(line.caps),
      recording: this.playback?.name ?? ''
    };
    if (line.name !== undefined) info.name = line.name;
    if (line.vendor !== undefined && line.product !== undefined) {
      info.vendor = line.vendor;
      info.product = line.product;
    }
    if (line.touch) info.touch = line.touch;
    if (line.motion) info.motion = line.motion;
    if (line.battery) info.battery = line.battery;
    if (line.playerLights) info.playerLights = line.playerLights;
    if (line.capsense) info.capsense = line.capsense;
    if (line.colours) info.colours = line.colours;
    if (line.hid) info.hid = line.hid;
    if (line.keyboard) info.keyboard = true;
    if (line.reported) info.reported = line.reported;
    // Only the engine thins its rows, and says which stream it sends.
    if (header.source === 'engine') info.stream = line.stream;
    return info;
  }
}

/** When a line's content happened, on the recording's clock: its latest time. */
function timeOf(message: EngineMessage): number | undefined {
  switch (message.type) {
    case 'device':
    case 'rate':
    case 'removed':
      return message.t;
    case 'gap':
      return message.to;
    case 'batch': {
      const times = [
        message.b.at(-1)?.[0],
        message.a.at(-1)?.[0],
        message.r?.at(-1)?.t,
        message.c?.at(-1)?.[0],
        message.m?.at(-1)?.[0],
        message.p?.t,
        message.l?.t,
        message.k?.at(-1)?.[0]
      ].filter((t) => t !== undefined);
      return times.length > 0 ? Math.max(...times) : undefined;
    }
    default:
      return undefined;
  }
}

/** The root layout makes the recorded source, and Open recording and the stage's notice reach it
 * from here. */
export const [getRecorded, setRecorded] = createContext<RecordedSource>();
