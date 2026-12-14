// The recorder: between the sources and what names their controls (control-map.ts), it passes on
// everything a source delivers, keeps every pad's latest state as its input passes, so a recording
// can start at any moment, and records one pad when asked, as a recording's lines (recording.ts).
// See docs/plan.md, Recordings.

import { createContext } from 'svelte';
import type {
  BatteryState,
  DeviceId,
  DeviceInfo,
  DeviceState,
  InputBatch,
  InputGap,
  InputSink,
  Micros,
  PlayerLightsState,
  RateMeasurement,
  SourceKind,
  SourceStatus
} from './contract';
import { RECORDING_LIMIT, RecordingWriter, type Described } from './recording';

/** A recording being made, or one that stopped and waits to be saved or discarded: the pad, the
 * source it is read through, when it began and stopped, in page milliseconds, and why it stopped
 * by itself, where it did: its pad went, or it reached RECORDING_LIMIT. */
export interface RecordingStatus {
  device: DeviceId;
  source: SourceKind;
  started: number;
  stopped?: number;
  ended?: 'gone' | 'full';
}

/** A recording as a file to save. */
export interface RecordingFile {
  name: string;
  text: string;
}

/** What the recorder keeps of a pad between its declarations: its state as its input passes. The
 * latest row of each kind is kept as it came, not copied. */
interface Tracked {
  info: DeviceInfo;
  state: DeviceState;
  held: Uint8Array;
  changeCount: number;
  axes: readonly number[] | undefined;
  touch: readonly number[] | undefined;
  motion: readonly number[] | undefined;
  battery: BatteryState | undefined;
  playerLights: PlayerLightsState | undefined;
  capsense: number | undefined;
}

export interface RecorderOptions {
  /** Page time in milliseconds, as `performance.now()` gives it. Tests pass their own clock. */
  now?: () => number;
  /** The date a recording's file is named by. */
  date?: () => Date;
  /** How large a recording grows before it stops by itself, as RECORDING_LIMIT says. */
  limit?: number;
}

export class Recorder implements InputSink {
  /** The recording being made, or waiting to be saved, which the stage's notice shows. */
  recording: RecordingStatus | undefined = $state.raw();
  /** Gives a pad's details, as Copy details does, and the map that names its numbered controls
   * here, which a recording of it is saved with, so whoever it is sent to reads the one and plays
   * it back named by the other; set by the screen once it can (see ui/RecordingDetails.svelte).
   * Not reactive. */
  describe: ((device: DeviceId) => Described | undefined) | undefined;

  readonly #next: InputSink;
  readonly #now: () => number;
  readonly #date: () => Date;
  readonly #limit: number;
  /** Every pad's state as its input passes, on the hot path, so never reactive. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #tracked = new Map<DeviceId, Tracked>();
  #writer: RecordingWriter | undefined;
  /** The pad being recorded, until its recording stops. */
  #device: DeviceId | undefined;
  #name = '';

  constructor(next: InputSink, options: RecorderOptions = {}) {
    this.#next = next;
    this.#now = options.now ?? (() => performance.now());
    // Read once, to name the file: nothing shows it.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    this.#date = options.date ?? (() => new Date());
    this.#limit = options.limit ?? RECORDING_LIMIT;
  }

  /** Whether a pad can be recorded now: one the recorder has seen declared, while no other
   * recording is being made or waits to be saved. */
  canRecord(device: DeviceId): boolean {
    return this.recording === undefined && this.#tracked.has(device);
  }

  /** Starts recording a pad: its declaration and its state as of now, then whatever its source
   * delivers. Does nothing where it cannot (see canRecord). */
  start(device: DeviceId): void {
    const tracked = this.#tracked.get(device);
    if (!tracked || this.recording) return;
    const now = this.#now();
    const start = Math.round(now * 1000);
    const state = stateOf(tracked);
    const source = tracked.info.source;
    this.#writer = new RecordingWriter(source, start, Math.min(start, state.t));
    this.#writer.connected(tracked.info, state);
    this.#device = device;
    this.#name = fileName(source, this.#date());
    this.recording = { device, source, started: now };
  }

  /** Stops the recording being made, which then waits to be saved or discarded. */
  stop(): void {
    this.#end(undefined);
  }

  /** The stopped recording as a file, with its pad's details and map in its header, as
   * `describe` gives them where they are not given, which the recorder then forgets. */
  take(described?: Described): RecordingFile | undefined {
    const writer = this.#writer;
    const device = this.recording?.device;
    if (!writer || this.#device !== undefined || device === undefined) return undefined;
    const file = { name: this.#name, text: writer.text(described ?? this.describe?.(device)) };
    this.discard();
    return file;
  }

  /** Forgets the recording, stopping it first if it is being made. */
  discard(): void {
    this.#device = undefined;
    this.#writer = undefined;
    this.recording = undefined;
  }

  #end(ended: RecordingStatus['ended']): void {
    const recording = this.recording;
    if (this.#device === undefined || !recording) return;
    this.#device = undefined;
    this.recording = { ...recording, stopped: this.#now(), ...(ended && { ended }) };
  }

  connected(info: DeviceInfo, state: DeviceState): void {
    this.#track(info, state);
    this.#next.connected(info, state);
  }

  changed(info: DeviceInfo, state: DeviceState): void {
    this.#track(info, state);
    if (this.#device === info.id) this.#writer!.changed(info, state);
    this.#next.changed(info, state);
  }

  input(batch: InputBatch): void {
    const tracked = this.#tracked.get(batch.device);
    if (tracked) {
      for (const [, index, value] of batch.buttons) tracked.held[index] = value;
      tracked.changeCount = batch.firstChange + batch.buttons.length;
      tracked.axes = batch.axes.at(-1) ?? tracked.axes;
      tracked.touch = batch.touch?.at(-1) ?? tracked.touch;
      tracked.motion = batch.motion?.at(-1) ?? tracked.motion;
      if (batch.battery) tracked.battery = batch.battery;
      if (batch.playerLights) tracked.playerLights = batch.playerLights;
      tracked.capsense = batch.capsense?.at(-1)?.[1] ?? tracked.capsense;
    }
    // Written before the next sink has it, which may move a row's time where it must.
    if (this.#device === batch.device) {
      this.#writer!.input(batch);
      if (this.#writer!.size >= this.#limit) this.#end('full');
    }
    this.#next.input(batch);
  }

  rate(measurement: RateMeasurement): void {
    if (this.#device === measurement.device) this.#writer!.rate(measurement);
    this.#next.rate(measurement);
  }

  gap(gap: InputGap): void {
    if (this.#device === gap.device) this.#writer!.gap(gap);
    this.#next.gap(gap);
  }

  disconnected(device: DeviceId, t: Micros, next?: DeviceId): void {
    this.#tracked.delete(device);
    if (this.#device === device) {
      this.#writer!.disconnected(device, t);
      this.#end('gone');
    }
    this.#next.disconnected(device, t, next);
  }

  status(kind: SourceKind, status: SourceStatus): void {
    this.#next.status(kind, status);
  }

  #track(info: DeviceInfo, state: DeviceState): void {
    const held = new Uint8Array(info.buttons.length);
    for (const index of state.held) held[index] = 1;
    this.#tracked.set(info.id, {
      info,
      state,
      held,
      changeCount: state.changeCount,
      axes: undefined,
      touch: undefined,
      motion: undefined,
      battery: undefined,
      playerLights: undefined,
      capsense: undefined
    });
  }
}

/**
 * A pad's state as the recorder has followed it, at the time of its latest declaration, which
 * every input since came after: its controls as they are now, so the input a recording carries
 * next follows on from it, as the line parser checks. The recording plays it at once, before
 * anything timed, so its time says only that.
 */
function stateOf(tracked: Tracked): DeviceState {
  const { state } = tracked;
  const held: number[] = [];
  tracked.held.forEach((value, i) => value && held.push(i));
  const out: DeviceState = {
    t: state.t,
    held,
    axes: tracked.axes ? tracked.axes.slice(1) : state.axes,
    changeCount: tracked.changeCount
  };
  const touch = tracked.touch ? tracked.touch.slice(1) : state.touch;
  const motion = tracked.motion ? tracked.motion.slice(1) : state.motion;
  const battery = tracked.battery
    ? { level: tracked.battery.level, status: tracked.battery.status }
    : state.battery;
  const lights = tracked.playerLights
    ? { lit: tracked.playerLights.lit, flashing: tracked.playerLights.flashing }
    : state.playerLights;
  if (touch) out.touch = touch;
  if (motion) out.motion = motion;
  if (battery) out.battery = battery;
  const capsense = tracked.capsense ?? state.capsense;
  if (lights) out.playerLights = lights;
  if (capsense !== undefined) out.capsense = capsense;
  return out;
}

/** The name a recording is saved as: `padbench-<source>-<date>-<time>.jsonl`, in local time. */
export function fileName(source: SourceKind, date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  const time = `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
  return `padbench-${source}-${day}-${time}.jsonl`;
}

/** The root layout makes the recorder, and Record and the stage's notice reach it from here. */
export const [getRecorder, setRecorder] = createContext<Recorder>();
