// What the UI shows about the controllers: a sink every source feeds, holding its results in
// Svelte state. Presses are not the hot path, so each button's pressed state is reactive on its
// own and only that button's element updates, and so is each trigger's, which changes only when
// the trigger is pressed or released. Axis values arrive up to hundreds of times a second and
// stay in plain arrays outside reactivity; whatever draws them reads them on its own frame.

import { createContext } from 'svelte';
import type { DodgeReadings } from '$lib/model/dodge';
import type { PadCheck } from '$lib/model/pad-check';
import { ReportIntervals } from '$lib/model/intervals';
import { motionUnits } from '$lib/model/motion';
import { MotionHistory } from '$lib/model/motion-history';
import { Orientation, type SensorClock } from '$lib/model/orientation';
import { ATTACKS } from '$lib/model/fighting';
import type { MotionInput } from '$lib/model/motions';
import { SecretSequence } from '$lib/model/secret';
import type { RacingReadings } from '$lib/model/racing/readings';
import type { ShooterReadings } from '$lib/model/shooter/readings';
import { DPAD_IDS, SocdCheck, type Direction, type Held } from '$lib/model/socd';
import { PadStats } from '$lib/model/stats';
import { TriggerState } from '$lib/model/triggers';
import type {
  AxisRow,
  BatteryState,
  ButtonChange,
  DeviceId,
  DeviceInfo,
  DeviceState,
  InputBatch,
  InputGap,
  InputSink,
  Micros,
  MotionInfo,
  PlayerLightsState,
  RateMeasurement,
  RawReport,
  SourceKind,
  SourceStatus
} from './contract';
import { normalizeAxis } from './contract';
import { DodgeTest } from './dodge-test.svelte';
import { FightingTest } from './fighting-test.svelte';
import { isXInputReport } from './hid/xinput-report';
import type { Seen } from './seen';
import type { RacingTest } from './racing-test.svelte';
import type { ShooterTest } from './shooter-test.svelte';

/** How long `Controller.samples` counts rows over, in microseconds. */
const SAMPLES_WINDOW_US = 1_000_000;

/** A stick or trigger is input once pushed past this much of its travel, which no drift reaches
 * (see `Controller.lastInput`). */
export const INPUT_TRAVEL = 0.25;

/** Counts rows as they reach the page, by their times: how many came a second, over about a
 * second of them. */
class RowCount {
  /** The first row's time in the second being counted, and the rows since. */
  #from: Micros | undefined;
  #counted = 0;

  /** Counts one row at `t`, and once a second of rows has gone by, returns how many a second. */
  count(t: Micros): number | undefined {
    let perSecond: number | undefined;
    if (this.#from === undefined) this.#from = t;
    else if (t - this.#from >= SAMPLES_WINDOW_US) {
      perSecond = Math.round((this.#counted * 1_000_000) / (t - this.#from));
      this.#from = t;
      this.#counted = 0;
    }
    this.#counted++;
    return perSecond;
  }

  reset(): void {
    this.#from = undefined;
    this.#counted = 0;
  }
}

/** Whether a reading carries a vendor and a product id. */
function hasIds(info: DeviceInfo): boolean {
  return info.vendor !== undefined && info.product !== undefined;
}

/** The name a reading reports, as it is compared across sources, or undefined where it has none. */
function nameKey(info: DeviceInfo): string | undefined {
  const name = info.name?.trim().toLowerCase();
  return name ? name : undefined;
}

/** The device Windows makes for every pad on its Xbox One driver, named "Controller (Xbox One For
 * Windows)", which WebHID opens in Chrome on Windows. A pad on its Xbox 360 driver has a device
 * with the same report at the pad's own ids (hid/xinput-report.ts). */
export const XBOX_ON_WINDOWS = { vendor: 0x045e, product: 0x02ff } as const;

/** Whether a reading is the Gamepad API's of an XInput pad, which says nothing of which pad it is:
 * no ids and no name, as Chrome on Windows reads a wired Xbox pad. */
export function isXInput(info: DeviceInfo): boolean {
  return (
    info.source === 'gamepad' &&
    info.reported?.xinput === true &&
    !hasIds(info) &&
    nameKey(info) === undefined
  );
}

/** Whether a reading is WebHID's of the device Windows makes for a pad on one of its Xbox
 * drivers, which an XInput pad could be (see Controllers.#sameIds): `045e:02ff`, on its Xbox One
 * driver, or any device with the report Windows writes for them, as one on its Xbox 360 driver
 * has at the pad's own ids. */
export function isXboxOnWindows(info: DeviceInfo): boolean {
  if (info.source !== 'webhid') return false;
  return (
    (info.vendor === XBOX_ON_WINDOWS.vendor && info.product === XBOX_ON_WINDOWS.product) ||
    isXInputReport(info.hid)
  );
}

/** The sensors' own clock in a motion row's values, after the six sensors, where the pad
 * reports one. */
function clockOf(motion: MotionInfo, values: readonly number[]): SensorClock | undefined {
  return motion.clock && values.length > 6 ? { ticks: values[6], ...motion.clock } : undefined;
}

/** Where a device's sticks are among its axes: each stick's x and y, by index. */
interface Sticks {
  left?: [x: number, y: number];
  right?: [x: number, y: number];
}

function dpadOf(info: DeviceInfo): Record<Direction, number> {
  const at = (direction: Direction) =>
    info.buttons.findIndex((button) => button.id === DPAD_IDS[direction]);
  return { up: at('up'), down: at('down'), left: at('left'), right: at('right') };
}

/** Where a device's triggers are among its axes, by index, or -1. */
function triggersOf(info: DeviceInfo): [left: number, right: number] {
  const at = (id: string) => info.axes.findIndex((axis) => axis.id === id);
  return [at('left_trigger'), at('right_trigger')];
}

function sticksOf(info: DeviceInfo): Sticks {
  const sticks: Sticks = {};
  for (const side of ['left', 'right'] as const) {
    const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
    const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
    if (x >= 0 && y >= 0) sticks[side] = [x, y];
  }
  return sticks;
}

/** One connected device as the UI sees it. */
export class Controller {
  /** Replaced whole by `changed`, never edited in place. */
  info: DeviceInfo;
  /** Whether each button is held, by its index in `info.buttons`. */
  pressed: boolean[];
  /** Whether each trigger is pressed, by its index in `info.axes`; false for any other axis. */
  triggers: boolean[];
  /** Every axis's latest raw value, in `info.axes` order. Not reactive. */
  axes: number[];
  /** Button changes so far. Not reactive. */
  changeCount: number;
  /** When the pad last had input, in page microseconds: a button pressed, or a stick or trigger
   * pushed past INPUT_TRAVEL, counted as it goes past rather than while it stays, so neither a
   * drifting stick nor one resting past it counts. Undefined until its first. Not reactive. */
  lastInput: Micros | undefined;
  /** When each control was pressed lately, by which a press seen through the pad's other source
   * links its two readings (see Controllers.#decideLink): the times within PRESSES_KEPT_US of its
   * latest. Not reactive. */
  readonly pressTimes: Record<string, Micros[]> = {};
  /** When the source declared the pad, the time of the state it connected with. */
  readonly listedAt: Micros;
  /** The buttons its listing held, by id: those held in the state it connected with, and those
   * the source delivered with the listing (see Controllers.input). Not reactive. */
  readonly listedHolding: string[];
  /** Whether the pad has changed since its source listed it: a button change or an axis row
   * after what the listing held (see Controllers.heldBack). */
  changed = $state(false);
  /** The presses whose link waits for the pad to change, since all it pressed near them is what
   * its listing held (see Controllers.#decideLink): each by the reading it came through, with
   * its control and its time, decided again as the pad first changes. Not reactive. */
  readonly undecided: { by: Controller; control: string; t: Micros }[] = [];
  /** The latest report rate, once a second from a source that counts it. */
  rate: RateMeasurement | undefined = $state.raw();
  /** The highest rate the pad kept for two readings in a row since it connected, in Hz (see
   * Controllers.rate); undefined until it has two. */
  rateHighest: number | undefined = $state.raw();
  /** Axis rows received a second, as they reached the page, after any thinning: measured over
   * about a second of rows, by their times. Undefined until a second of rows has come. */
  samples: number | undefined = $state.raw();
  /** The same for motion rows, from a device that declares motion. */
  motionSamples: number | undefined = $state.raw();
  /** The latest touch and motion values, a row's without its time, from a device that declares
   * them. Set once a batch, every few milliseconds, so not reactive, as `axes` is not: what shows
   * them reads them on its own frame, and a batch leaves Svelte nothing to flush. */
  touch: readonly number[] | undefined;
  motion: readonly number[] | undefined;
  /** The battery's latest reading, from a device that declares it. */
  battery: BatteryState | undefined = $state.raw();
  /** What its player lights show, from a device that declares them, once the pad has said. */
  playerLights: PlayerLightsState | undefined = $state.raw();
  /** Its touch sensors touched, a bit each in their declared order, from a device that declares
   * them. A person's touch changes it a few times a second at most, so it is reactive. */
  capsense: number | undefined = $state.raw();
  /** The touch sensors to show as touched: those touched now, and for `BRIEF_TOUCH_MS` those
   * touched and let go within one batch, which no frame would otherwise see, so a tap shows on the
   * drawing and in the Raw tab while `capsense` keeps what the pad says now. */
  capsenseShown: number | undefined = $state.raw();
  /** The touch sensors shown for a brief touch, and each one's timer, by its index in the
   * declared order, which lets it go `BRIEF_TOUCH_MS` after its own tap. */
  #brief = 0;
  #briefEnds: (ReturnType<typeof setTimeout> | undefined)[] = [];
  /** The latest time the page was hidden, or out of focus where that stops the browser too, for
   * long enough to say so, while the browser stopped reporting this pad, until its notice is
   * dismissed (screen/Notices.svelte). */
  hidden: { from: Micros; to: Micros; cause: 'hidden' | 'unfocused' } | undefined = $state.raw();
  /** The latest report of each report id, as the device sent it, from a source that sees them.
   * Not reactive: the raw report view reads it on its own frame. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly reports = new Map<number, RawReport>();
  /** While the guided capture records, it is handed every raw report as it comes. Not reactive. */
  recorder: ((report: RawReport) => void) | undefined;
  /** Tells it apart from other connected pads with the same name, or none (see `numbered`). */
  readonly number: number;
  /** The pad this reading is of, which the stage keeps its cards open for: its own id, or where it
   * took the place of a reading of the pad that went silent a moment before, that one's pad (see
   * Controllers.disconnected). */
  readonly pad: DeviceId;
  /** Watches this pad's presses for the sequence that shows the details. Not reactive. */
  readonly secret = new SecretSequence();
  /** What padbench measures of the pad as it is used: presses, chatter, the sticks' reach and
   * drift, and the axes' ranges. Not reactive; `version` moves on when a press or a bounce
   * changes what the cards show. */
  readonly stats = new PadStats();
  /** How the pad is turned in space, from its motion sensors, for the 3D pad and the angles. Not
   * reactive: the 3D pad reads it on its own frame, and the angles as the motion moves on. */
  readonly orientation = new Orientation();
  /** The time between reports, from a source that passes on every report's time: WebHID, and
   * the engine while it sends the full stream. Not reactive; the Polling rate card reads it. */
  readonly intervals = new ReportIntervals();
  /** While /polling-rate-test watches this pad, receives every report timestamp (and HID report id,
   * raw payload, and exact per-report pressed/axes snapshot). Not reactive. */
  onReport:
    | ((
        t: Micros,
        reportId?: number,
        data?: DataView,
        pressed?: readonly boolean[],
        axes?: readonly number[]
      ) => void)
    | undefined;
  /** The last few seconds of the motion sensors, in their units, for the Motion card's traces.
   * Not reactive; the traces read it on their own frame. */
  readonly motionHistory = new MotionHistory();
  /** Follows the directions and attacks for the fighting-game test, once its code has loaded with
   * its dialog (see followMotions). Not reactive. */
  motions: MotionInput | undefined;
  /** The SOCD check, and the pairs of opposite directions the pad reported together. Not
   * reactive; `version` moves on when it changes what is shown. */
  readonly socd = new SocdCheck();
  /** Whether an attack button went down in the report being taken, the SOCD check's marker. */
  #marker = false;
  /** When each control was last pressed, while its press waits to be paired with the same press
   * through the pad's other source. Not reactive. */
  readonly pressedAt: Record<string, Micros> = {};
  /** On a WebHID reading linked to the Gamepad API's, how much later the Gamepad API saw each of
   * the latest presses both saw, in microseconds (see Comparison view). */
  delays: readonly number[] = $state.raw([]);
  /** On a WebHID reading of a pad switched to its full report while it was read, whether the
   * Gamepad API keeps following it: when it switched, and of the presses WebHID saw since, how
   * many the Gamepad API saw too, and how many it did not within SAME_PRESS_US. */
  following: { since: Micros; followed: number; missed: number } | undefined = $state.raw();
  version = $state(0);
  /** What the shoot 'em up test reads from every row and every d-pad press, while it watches this
   * pad. Not reactive. */
  dodge: DodgeReadings | undefined;
  /** What the first-person shooter test reads from every row, while it watches this pad. Not
   * reactive. */
  shooter: ShooterReadings | undefined;
  /** What the racing test reads from every row and every motion row, while it watches this pad.
   * Not reactive. */
  racing: RacingReadings | undefined;
  /** The check of every control, which takes every press, release, and stick and axis reading
   * while it runs (see docs/plan.md, Sending a pad's details). Not reactive: whatever moves it on
   * moves `version`. */
  check: PadCheck | undefined;
  /** The four presses a guess at its buttons asks for, which take every press while they are
   * asked (see docs/plan.md, Model matching). Not reactive, as `check` is not. */
  presses: PadCheck | undefined;
  #sticks: Sticks;
  /** Where the triggers are among the axes, or -1. */
  #triggerAxes: [left: number, right: number];
  /** Where the d-pad's directions are among the buttons, or -1, and what they hold now, reused
   * for every press. */
  #dpad: Record<Direction, number>;
  readonly #held: Held = { up: false, down: false, left: false, right: false };
  /** Each axis's latest value, normalised, reused for every row. */
  #normalised: number[] = [];
  /** The triggers as every axis row moves them, which `triggers` follows. Not reactive. */
  #triggerState: TriggerState;
  /** Set when input went missing: even when only axis rows were lost, they may have held a
   * trigger's crossings, so the next state is taken as it is. */
  #lost = false;
  /** Counts the axis and motion rows for `samples` and `motionSamples`. Not reactive. */
  #axisRows = new RowCount();
  #motionRows = new RowCount();
  /** Whether the left stick, the right stick, then each trigger, is pushed past INPUT_TRAVEL
   * now, reused for every row. */
  readonly #pushed: boolean[] = [];

  constructor(info: DeviceInfo, state: DeviceState, number: number, pad = info.id) {
    this.number = number;
    this.pad = pad;
    this.listedAt = state.t;
    this.listedHolding = state.held.map((index) => info.buttons[index].id);
    this.info = $state.raw(info);
    this.#sticks = sticksOf(info);
    this.#triggerAxes = triggersOf(info);
    this.#dpad = dpadOf(info);
    this.pressed = $state(heldButtons(info, state));
    this.#triggerState = new TriggerState(info.axes, state.axes);
    this.triggers = $state(pressedTriggers(info, this.#triggerState));
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
    this.#takeExtras(state);
    this.#takeAxes(info, state);
  }

  /** Takes the axes of a state the device is declared with, as it connects and as it is declared
   * anew: notes which sticks and triggers the state holds pushed, which is no input, and holds
   * each stick where the state puts it, as a reading at its time. A declaration can put a stick
   * where no row did: one it names for the first time, as once models.json is read while the
   * stick is pushed, whose release would otherwise go uncounted. */
  #takeAxes(info: DeviceInfo, state: DeviceState): void {
    const values = state.axes.map((v, i) => normalizeAxis(info.axes[i], v));
    this.#pushes(values);
    const { left, right } = this.#sticks;
    if (left) this.stats.left.sample(values[left[0]], values[left[1]], state.t);
    if (right) this.stats.right.sample(values[right[0]], values[right[1]], state.t);
  }

  /** Takes the touch, motion, battery, player lights and touch sensors a device's state gives, or
   * none. */
  #takeExtras(state: DeviceState): void {
    this.touch = state.touch;
    this.motion = state.motion;
    this.battery = state.battery;
    this.playerLights = state.playerLights;
    this.capsense = state.capsense;
    for (const ends of this.#briefEnds) clearTimeout(ends);
    this.#briefEnds = [];
    this.#brief = 0;
    this.capsenseShown = state.capsense;
    const ranges = this.info.motion;
    if (ranges && state.motion) {
      const { gyro, accel } = motionUnits(state.motion, ranges.gyroRange, ranges.accelRange);
      this.orientation.update(gyro, accel, state.t, clockOf(ranges, state.motion));
    }
  }

  /** Takes a new description and an authoritative state, replacing what was built up. A trigger
   * resting between the thresholds keeps what it was, unless input was lost before the state. */
  reset(info: DeviceInfo, state: DeviceState): void {
    this.info = info;
    this.#sticks = sticksOf(info);
    this.#triggerAxes = triggersOf(info);
    this.#dpad = dpadOf(info);
    this.pressed = heldButtons(info, state);
    const previous = this.#lost ? undefined : this.#triggerState;
    this.#lost = false;
    this.#triggerState = new TriggerState(info.axes, state.axes, previous);
    this.triggers = pressedTriggers(info, this.#triggerState);
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
    this.#takeExtras(state);
    this.#takeAxes(info, state);
    // A new description can mean other reports, such as a Bluetooth pad's full ones.
    this.reports.clear();
    // Or another stream, whose rows are counted afresh.
    this.#axisRows.reset();
    this.intervals.reset();
    this.motionHistory.clear();
    this.#motionRows.reset();
  }

  /** Clears seen button presses, chatter, and timed presses for this reading. */
  resetButtons(): void {
    this.stats.resetButtons();
    this.version++;
  }

  /** Input went missing: all of it, or only axis rows, which hold the triggers' crossings. */
  lose(lost: InputGap['lost'] = 'all'): void {
    this.#lost = true;
    this.intervals.break();
    const { axes } = this.#triggerState;
    this.stats.lose(lost === 'all' ? undefined : axes.map((i) => this.info.axes[i].id));
  }

  /** Takes a batch's axis rows. Each row moves the triggers, so a pull too short to outlast a
   * batch still counts; only the last is kept as the axes' latest values. */
  takeRows(rows: readonly AxisRow[]): void {
    for (const row of rows) if (this.#triggerState.sample(row, 1)) this.#syncTriggers(row[0]);
    for (const row of rows) {
      const perSecond = this.#axisRows.count(row[0]);
      if (perSecond !== undefined) this.samples = perSecond;
      this.#trace(row);
    }
    const last = rows[rows.length - 1];
    if (last) for (let i = 1; i < last.length; i++) this.axes[i - 1] = last[i];
  }

  /** Takes a batch's touch, motion and touch sensor rows and its battery and player lights
   * readings: only the latest of each is kept, and the motion rows are counted. */
  takeExtras(batch: InputBatch): void {
    const touch = batch.touch?.at(-1);
    if (touch) this.touch = touch.slice(1);
    const motion = batch.motion;
    if (motion && motion.length > 0) {
      const ranges = this.info.motion;
      for (const row of motion) {
        const perSecond = this.#motionRows.count(row[0]);
        if (perSecond !== undefined) this.motionSamples = perSecond;
        if (!ranges) continue;
        const values = row.slice(1);
        const { gyro, accel } = motionUnits(values, ranges.gyroRange, ranges.accelRange);
        this.orientation.update(gyro, accel, row[0], clockOf(ranges, values));
        this.motionHistory.add(row[0], gyro, accel);
        this.racing?.move(gyro, accel, row[0], this.orientation.still);
      }
      this.motion = motion[motion.length - 1].slice(1);
    }
    if (batch.battery) this.battery = { level: batch.battery.level, status: batch.battery.status };
    const lights = batch.playerLights;
    if (lights) this.playerLights = { lit: lights.lit, flashing: lights.flashing };
    const sensed = batch.capsense;
    if (sensed && sensed.length > 0) {
      // A sensor touched within the batch and let go by its end shows for a moment all the same.
      let before = this.capsense ?? 0;
      let rose = 0;
      for (const [, touched] of sensed) {
        rose |= touched & ~before;
        before = touched;
      }
      this.capsense = before;
      const brief = rose & ~before;
      for (let i = 0; brief >> i; i++) {
        const bit = 1 << i;
        if (!(brief & bit)) continue;
        this.#brief |= bit;
        clearTimeout(this.#briefEnds[i]);
        this.#briefEnds[i] = setTimeout(() => {
          this.#briefEnds[i] = undefined;
          this.#brief &= ~bit;
          this.capsenseShown = (this.capsense ?? 0) | this.#brief;
        }, BRIEF_TOUCH_MS);
      }
      this.capsenseShown = before | this.#brief;
    }
  }

  /** Writes the triggers that flipped at `t`, and only those, to the reactive state, and counts
   * them as presses and releases. */
  #syncTriggers(t: Micros): void {
    const { axes, pressed } = this.#triggerState;
    for (let i = 0; i < axes.length; i++) {
      if (this.triggers[axes[i]] === pressed[i]) continue;
      this.triggers[axes[i]] = pressed[i];
      this.count(this.info.axes[axes[i]].id, pressed[i], t);
    }
    this.settle();
  }

  /** Hands the fighting-game test's matcher this pad's input from now on, starting from the
   * directions it holds now, as though it had followed them all along. An attack held now counts
   * from its next press. */
  followMotions(motions: MotionInput): void {
    const t = this.lastInput ?? 0;
    for (const [index, down] of this.pressed.entries()) {
      const direction = down ? DPAD[this.info.buttons[index].id] : undefined;
      if (direction) motions.dpad(direction, true, t);
    }
    const { left } = this.#sticks;
    const values = this.#normalised;
    if (left) motions.stick(values[left[0]] ?? 0, values[left[1]] ?? 0, t);
    this.motions = motions;
  }

  /** Counts a control's press or release at `t`; a release changes what is shown only when it
   * times the control's press. */
  count(control: string, down: boolean, t: Micros): void {
    if (!down) {
      this.motions?.release(control, t);
      if (this.check?.release(control)) this.version++;
      if (this.stats.release(control, t)) this.version++;
      return;
    }
    if (ATTACKS.has(control)) this.#marker = true;
    this.check?.press(control);
    this.presses?.press(control);
    this.stats.press(control, t);
    this.motions?.press(control, t);
    this.version++;
  }

  /** Hands the SOCD check the report just counted, once all of its changes are in. */
  settle(): void {
    const marker = this.#marker;
    this.#marker = false;
    if (this.socd.take(this.#dpadHeld(), marker)) this.version++;
  }

  /** Whether the pad has all four of a d-pad's directions, which the SOCD check needs. */
  get hasDpad(): boolean {
    return Object.values(this.#dpad).every((index) => index >= 0);
  }

  /** Starts the SOCD check afresh. */
  checkSocd(): void {
    this.socd.start(this.#dpadHeld());
    this.version++;
  }

  cancelSocd(): void {
    this.socd.cancel();
    this.version++;
  }

  /** The d-pad's directions held now. */
  #dpadHeld(): Held {
    const held = this.#held;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const index = this.#dpad[direction];
      held[direction] = index >= 0 && this.pressed[index] === true;
    }
    return held;
  }

  /** Notes which sticks and triggers are pushed past INPUT_TRAVEL, from the axes' normalised
   * values, and returns whether any went past since the last time. */
  #pushes(values: readonly number[]): boolean {
    const { left, right } = this.#sticks;
    const triggers = this.#triggerState.axes;
    const pushed = this.#pushed;
    pushed.length = 2 + triggers.length;
    let went = false;
    for (let i = 0; i < pushed.length; i++) {
      const stick = i === 0 ? left : right;
      const past =
        i < 2
          ? stick !== undefined && Math.hypot(values[stick[0]], values[stick[1]]) > INPUT_TRAVEL
          : values[triggers[i - 2]] > INPUT_TRAVEL;
      if (past && !pushed[i]) went = true;
      pushed[i] = past;
    }
    return went;
  }

  /** Traces one axis row: every axis's range, each stick's reach and drift, and input. */
  #trace(row: AxisRow): void {
    const { axes } = this.info;
    const values = this.#normalised;
    values.length = axes.length;
    for (let i = 0; i < axes.length; i++) values[i] = normalizeAxis(axes[i], row[i + 1]);
    this.stats.range(values);
    if (this.check?.axes(values)) this.version++;
    if (this.#pushes(values)) this.lastInput = row[0];
    const { left, right } = this.#sticks;
    if (left) {
      this.stats.left.sample(values[left[0]], values[left[1]], row[0]);
      this.motions?.stick(values[left[0]], values[left[1]], row[0]);
      if (this.check?.stick('left', values[left[0]], values[left[1]])) this.version++;
    }
    if (right) {
      this.stats.right.sample(values[right[0]], values[right[1]], row[0]);
      if (this.check?.stick('right', values[right[0]], values[right[1]])) this.version++;
    }
    // Only while a test watches the pad, and with nothing allocated, as this runs for every row.
    this.dodge?.sample(
      left && values[left[0]],
      left && values[left[1]],
      right && values[right[0]],
      right && values[right[1]]
    );
    this.shooter?.sample(
      right && values[right[0]],
      right && values[right[1]],
      this.#triggerAxes[0] >= 0 ? values[this.#triggerAxes[0]] : undefined,
      this.#triggerAxes[1] >= 0 ? values[this.#triggerAxes[1]] : undefined
    );
    this.racing?.sample(
      left && values[left[0]],
      left && values[left[1]],
      this.#triggerAxes[0] >= 0 ? values[this.#triggerAxes[0]] : undefined,
      this.#triggerAxes[1] >= 0 ? values[this.#triggerAxes[1]] : undefined,
      row[0]
    );
  }
}

/** The d-pad's buttons, by the direction each gives the fighting-game test. */
const DPAD: Record<string, 'up' | 'down' | 'left' | 'right' | undefined> = {
  dpad_up: 'up',
  dpad_down: 'down',
  dpad_left: 'left',
  dpad_right: 'right'
};

/** Two devices a source reports under one name, which only a number tells apart. */
function sameName(a: DeviceInfo, b: DeviceInfo): boolean {
  return a.source === b.source && a.name === b.name && a.recording === b.recording;
}

function heldButtons(info: DeviceInfo, state: DeviceState): boolean[] {
  const pressed = new Array<boolean>(info.buttons.length).fill(false);
  for (const index of state.held) pressed[index] = true;
  return pressed;
}

function pressedTriggers(info: DeviceInfo, triggers: TriggerState): boolean[] {
  const pressed = new Array<boolean>(info.axes.length).fill(false);
  triggers.axes.forEach((axis, i) => (pressed[axis] = triggers.pressed[i]));
  return pressed;
}

/** Something for the live region to announce: a connect or disconnect, or the debugging details
 * shown or hidden. Each has its own `id`, so two that read the same are still announced twice. */
export type Announcement =
  | {
      id: number;
      kind: 'connected' | 'disconnected';
      name: string | undefined;
      /** Read through XInput, which gives no name. */
      xinput: boolean;
      /** The controller's number, and whether its name shows it, as the screen names it as the
       * announcement is made (see Controllers.numberOf and numbered). */
      number: number;
      numbered: boolean;
      /** The source it came through, since a pad WebHID starts or stops reading is the same
       * pad the Gamepad API still reads. */
      source: SourceKind;
      /** The keyboard, read as a controller, which has no name of its own. */
      keyboard: boolean;
    }
  | { id: number; kind: 'details_shown' | 'details_hidden' };

/** Where the page remembers, in this browser only, that the debugging details are shown. */
const DETAILS_KEY = 'padbench.details';

/** How long a touch sensor touched and let go within one batch shows as touched, in milliseconds:
 * long enough to see, and for the Raw tab to name it. */
export const BRIEF_TOUCH_MS = 150;

/** Two sources' presses of one control this close together, in microseconds, are one press. */
const SAME_PRESS_US = 250_000;

/** How much earlier than WebHID the Gamepad API can stamp one press, in microseconds: Chrome
 * stamps its by the poll or the report that brought it, which can come out a little before the
 * time of WebHID's event. */
const STAMP_SLACK_US = 8_000;

/** How long after a press reaches the page the link it may make is decided, in milliseconds: its
 * window, and a poll of the Gamepad API's, however slow a frame comes, so every press of the same
 * control within the window has reached the page by then. */
const LINK_DECIDED_MS = SAME_PRESS_US / 1000 + 50;

/** A reading keeps the press times of a control this far back from its latest, in microseconds,
 * which covers every decision still to come. */
const PRESSES_KEPT_US = 1_000_000;

/** Whether a batch holds a button change or an axis row after `t`. */
function changesAfter(batch: InputBatch, t: Micros): boolean {
  return batch.buttons.some((change) => change[0] > t) || batch.axes.some((row) => row[0] > t);
}

/** Whether a reading is of a pad in a reduced report, which a switch to its full one would give
 * more: a Bluetooth Sony pad's, read through WebHID. */
function reduced(info: DeviceInfo): boolean {
  const { touch, motion, battery } = info.capabilities;
  return [touch, motion, battery].includes('after_switch');
}

/** The delays kept for the comparison. */
const DELAYS_KEPT = 32;

/** Announcements kept in the live region: enough for a snapshot of several pads at once. */
const ANNOUNCEMENTS_KEPT = 8;

/** Two sources reading one pad, the Gamepad API and WebHID, see its sequence end this close
 * together, in page microseconds; the same sequence counts once. */
const SAME_SEQUENCE_US = 500_000;

/** A page hidden for less than this, as a quick switch away and back is, missed too little for a
 * notice. */
export const HIDDEN_NOTICE_US = 1_000_000;

/** How long a reading whose source keeps listening for it stays after it goes, in milliseconds, as
 * WebHID's of a pad gone silent does: the pad's next reading, coming within it, takes its place
 * (see Controllers.disconnected). */
export const RETURN_MS = 2000;

export class Controllers implements InputSink {
  /** Connected devices, in the order they connected, from every source. */
  devices: Controller[] = $state([]);
  /** Each running source's status, by kind. The page can run several at once: the Gamepad API,
   * and WebHID beside it. */
  sources: Partial<Record<SourceKind, SourceStatus>> = $state({});
  /** What tells padbench.com of what the page sees, on padbench.com alone (the root layout's, of
   * seen.ts), for the later part that sees what is no controller (ui/others.svelte.ts). */
  report: ((seen: Seen) => void) | undefined;
  /** Whether what could name a pad's numbered controls is still loading, the models and the later
   * parts, as the tester's screen says while it is there and they are: until they are in, or have
   * failed, a pad nothing names may yet be named, and padbench.com is not told of it (seen.ts). On
   * a page without the screen, as Help, nothing loads that would name one. */
  namingPending = $state(false);
  /** The latest announcements, oldest first. */
  announcements: Announcement[] = $state([]);
  /** Whether the debugging details, Open recording in the status bar and keyboard mode's toggle,
   * are shown. Off until a pad presses A B X Y Y B A (see SecretSequence), then remembered in
   * this browser. */
  details = $state(false);
  /** The latest input on any controller (see `Controller.lastInput`): which, and when. A new
   * object each time, so whatever follows input, such as choosing the controller it came from,
   * sees it again. */
  lastInput: { device: DeviceId; t: Micros } | undefined = $state.raw();
  /** The pads whose Gamepad API and WebHID readings a press linked, each reading to the other's
   * (see #decideLink); others are linked by their ids alone (see linkOf). */
  links: Record<DeviceId, DeviceId> = $state({});
  /** The fighting-game test: the pad it watches, the commands performed, its input history, its
   * game, which comes with its dialog, and the dummy's settings. */
  readonly fightingTest = new FightingTest();
  /** The shoot 'em up test: the pad it watches, its readings and its game. */
  readonly dodgeTest = new DodgeTest();
  /** The racing test: the pad it watches, its readings, its game and the steering settings,
   * which it keeps in this browser. Made by its dialog as it first opens, which brings it, since
   * nothing needs it before (docs/plan.md, Performance). */
  racingTest: RacingTest | undefined;
  /** The first-person shooter test: the pad it watches, its readings, its game and the look
   * settings. Made by its dialog as it first opens, as the racing test is. */
  shooterTest: ShooterTest | undefined;

  // An index for the sources' calls, never read by a component: `devices` is what they watch.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #byId = new Map<DeviceId, Controller>();
  #announced = 0;
  /** Which controller last toggled the details, and when. */
  #toggled: { by: Controller; t: Micros } | undefined;
  /** The readings that went while their source keeps listening for them, each by the id its pad's
   * next reading will have, until that comes or RETURN_MS has passed (see disconnected). Not
   * reactive: only the sources' calls read it. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #returning = new Map<
    DeviceId,
    { controller: Controller; timer: ReturnType<typeof setTimeout> }
  >();
  /** What is told of each reading that takes another's place (see onFollow). */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #followers = new Set<(from: DeviceId, to: DeviceInfo) => void>();

  connected(device: DeviceInfo, state: DeviceState): void {
    const gone = this.#returning.get(device.id);
    if (gone) {
      this.#returning.delete(device.id);
      clearTimeout(gone.timer);
      this.#follow(gone.controller, device, state);
      return;
    }
    // The lowest number no connected pad of the same name from the same source has, so two
    // unnamed pads, or two of one model, can be told apart within what one source shows. A
    // reading keeps it while it stays connected, but its name shows it less the readings held
    // back below it, which take no number (see numberOf): a pad's shown number counts the
    // readings of its name shown before it, so it moves as one of those shows or waits. Each
    // source numbers its own pads, so one pad read by two sources is not "2" through the second,
    // but two pads of one model can be numbered differently by each: numbers do not say which pad
    // is which across sources, which linking them (the comparison view) will.
    const taken = this.devices.filter((c) => sameName(c.info, device)).map((c) => c.number);
    let number = 1;
    while (taken.includes(number)) number++;
    const controller = new Controller(device, state, number);
    this.#byId.set(device.id, controller);
    this.devices.push(controller);
    // Every reading's coming is announced, by its source: as Chrome lists pads, nothing yet says
    // which will be held back, and one held back now may be a pad that shows once it is used.
    this.#announce('connected', controller);
  }

  /** Whether a controller's name needs its number to tell it from another connected one shown. */
  numbered(controller: Controller): boolean {
    return (
      this.numberOf(controller) > 1 ||
      this.devices.some(
        (c) => c !== controller && sameName(c.info, controller.info) && !this.heldBack(c)
      )
    );
  }

  /** The number a controller's name shows: its own, less one for each reading of its name below
   * it that waits unseen (see heldBack), so it counts the readings of its name shown before it. A
   * pad the browser listed after the Bluetooth device Windows keeps for it is not "2" while it
   * shows alone, and an untouched pad that shows once it is used moves the next one's up. */
  numberOf(controller: Controller): number {
    const below = this.devices.filter(
      (c) =>
        c !== controller &&
        c.number < controller.number &&
        sameName(c.info, controller.info) &&
        this.heldBack(c)
    );
    return controller.number - below.length;
  }

  /** The connected readings that could be the same pad as `controller` through either source, the
   * Gamepad API or WebHID, itself included: those with its vendor and product id. Where the Gamepad
   * API gives a pad no ids, as Chrome on a Mac gives none for the PlayStation pads it reads through
   * Apple's Game Controller framework, the name it reports stands in for them: WebHID's devices of
   * that name, and the Gamepad API's other pads of that name with no ids. An XInput pad, which it
   * gives neither, as Chrome on Windows reads a pad on either of Windows' Xbox drivers, could be
   * any device Windows makes for such a pad, whatever its ids (see isXboxOnWindows), while WebHID
   * reads one, and every other XInput pad is another of them; with no such device, it has none, as
   * before. Such a device, in turn, could be any XInput pad, or another such device's. A pad played from a recording
   * is never one of them, nor has any: it is never linked to a pad read now. */
  #sameIds(controller: Controller): { polled: Controller[]; hid: Controller[] } | undefined {
    const { info } = controller;
    if ((info.source !== 'gamepad' && info.source !== 'webhid') || info.recording !== undefined) {
      return undefined;
    }
    const ofSource = (kind: SourceKind) =>
      this.devices.filter((c) => c.info.source === kind && c.info.recording === undefined);
    if (isXInput(info) || isXboxOnWindows(info)) {
      const hid = ofSource('webhid').filter((c) => isXboxOnWindows(c.info));
      if (hid.length === 0) return undefined;
      return { polled: ofSource('gamepad').filter((c) => isXInput(c.info)), hid };
    }
    if (info.source === 'gamepad' && !hasIds(info)) {
      const name = nameKey(info);
      if (name === undefined) return undefined;
      return {
        polled: ofSource('gamepad').filter((c) => !hasIds(c.info) && nameKey(c.info) === name),
        hid: ofSource('webhid').filter((c) => nameKey(c.info) === name)
      };
    }
    if (!hasIds(info)) return undefined;
    const ids = (other: DeviceInfo) =>
      other.vendor === info.vendor && other.product === info.product;
    return {
      polled: ofSource('gamepad').filter((c) =>
        hasIds(c.info)
          ? ids(c.info)
          : info.source === 'webhid' &&
            nameKey(info) !== undefined &&
            nameKey(c.info) === nameKey(info)
      ),
      hid: ofSource('webhid').filter((c) => ids(c.info))
    };
  }

  /** The same pad through its other source (docs/plan.md, WebHID: opt-in, pad by pad): linked by
   * a press seen through both (see #decideLink), for as long as both stay connected; failing
   * such a press, by vendor and product id, or the name standing in for them (see #sameIds), while
   * the two are the only connected readings with them, one in each source. */
  linkOf(controller: Controller): Controller | undefined {
    const linked = this.links[controller.info.id];
    if (linked !== undefined) return this.#byId.get(linked);
    // Both ways: where a name stands in for ids, two readings can each see different others.
    const other = this.#onlyOther(controller);
    return other && this.#onlyOther(other) === controller ? other : undefined;
  }

  /** The reading through the other source that could be the same pad as `controller`, while it
   * is the only one there and `controller` the only one through its own. */
  #onlyOther(controller: Controller): Controller | undefined {
    const same = this.#sameIds(controller);
    if (!same || same.hid.length !== 1 || same.polled.length !== 1) return undefined;
    return controller.info.source === 'webhid' ? same.polled[0] : same.hid[0];
  }

  /** Whether another reading shares `controller`'s ids through the same source, so its readings
   * wait for a press to link them: two of one model, such as two DualSenses, or a pad beside the
   * Bluetooth device Windows keeps for it. */
  matchesOthers(controller: Controller): boolean {
    const same = this.#sameIds(controller);
    return same !== undefined && (same.hid.length > 1 || same.polled.length > 1);
  }

  /** Whether another pad in use shares `controller`'s ids: as matchesOthers, less a Gamepad API
   * reading that has not changed since it was listed while another with its ids has, which the
   * player does not see as a pad of its own (see heldBack). */
  matchesOthersInUse(controller: Controller): boolean {
    const same = this.#sameIds(controller);
    if (!same) return false;
    const inUse = same.polled.filter(
      (c) => c.changed || !same.polled.some((other) => other !== c && other.changed)
    );
    return same.hid.length > 1 || inUse.length > 1;
  }

  /** Whether a press on `controller` could link it: no link yet, and a reading through its other
   * source with its ids, also unlinked, to link it to. */
  awaitsPress(controller: Controller): boolean {
    if (this.linkOf(controller)) return false;
    const same = this.#sameIds(controller);
    if (!same) return false;
    const other = controller.info.source === 'webhid' ? same.polled : same.hid;
    return other.some((c) => this.links[c.info.id] === undefined);
  }

  /** Whether a reading waits unseen, so a pad never shows twice. Never a linked one, nor one with
   * neither ids nor a name. A WebHID reading waits for its Gamepad API reading: one whose ids a
   * pad the Gamepad API reads has, not yet linked. A Gamepad API reading waits while it has not
   * changed since the browser listed it and another reading with its ids, through either source,
   * has: the Bluetooth device Windows keeps for a pad now on its cable never changes, and an
   * untouched second pad of the model shows once it is used. A reading that waits itself holds
   * none back: a pad WebHID reads, whose press has just listed it beside another pad with its ids,
   * would otherwise go unseen through both sources until its Gamepad API reading changed. */
  heldBack(controller: Controller): boolean {
    if (this.linkOf(controller)) return false;
    const same = this.#sameIds(controller);
    if (!same) return false;
    if (controller.info.source === 'webhid') return same.polled.some((c) => !this.linkOf(c));
    if (controller.changed) return false;
    return [...same.polled, ...same.hid].some(
      (c) => c !== controller && c.changed && !this.heldBack(c)
    );
  }

  /** The reading whose name the screen gives `controller`: its own, or where it reports none
   * and is linked to one that does, as an XInput pad to the device Windows makes for it, that
   * one's, so the pad keeps one name through either source. */
  namedBy(controller: Controller): Controller {
    if (controller.info.name !== undefined || controller.info.keyboard) return controller;
    const twin = this.linkOf(controller);
    return twin?.info.name !== undefined ? twin : controller;
  }

  /** The same pad through its other source, for the comparison: its link, once WebHID decodes it
   * (docs/plan.md, Comparison view). */
  twinOf(controller: Controller): Controller | undefined {
    const twin = this.linkOf(controller);
    const hid = controller.info.source === 'webhid' ? controller : twin;
    if (!twin || !hid || (hid.info.buttons.length === 0 && hid.info.axes.length === 0)) {
      return undefined;
    }
    return twin;
  }

  /** Keeps a press of `control` at `t` through a reading with ids, or a name standing in for them
   * (see #sameIds), and decides whether it links the reading once every press that could pair with
   * it has reached the page (see #decideLink). */
  #linkByPress(controller: Controller, control: string, t: Micros): void {
    if (!this.#sameIds(controller)) return;
    const times = (controller.pressTimes[control] ??= []);
    times.push(t);
    while (times[0] < t - PRESSES_KEPT_US) times.shift();
    setTimeout(() => this.#decideLink(controller, control, t), LINK_DECIDED_MS);
  }

  /** Links two readings of one pad by a press of `control` at `t`: the same control pressed
   * through exactly one Gamepad API reading and exactly one WebHID reading with the ids of the
   * reading it came through, and through no other reading with them. Decided once the window has
   * passed, so a press through two pads at once links neither, whichever the browser read first.
   * A control, rather than any input, so a stick resting at the edge of its travel on another pad
   * cannot spoil it. The window opens one way between the sources, since the Gamepad API can see
   * a press well after WebHID does, but not before it, past a few milliseconds of stamping: so a
   * pad's press through the Gamepad API never pairs with another pad's through WebHID that came
   * well after it. Each press through either reading decides, so one that reaches the page late
   * still links.
   *
   * What the listing delivered, on a Gamepad API reading that has not changed since, is no press
   * of its own yet: it may be the PS button the Bluetooth device Windows keeps was listed holding,
   * which never changes. So the press waits on that reading, and is decided again as it first
   * changes (see input): the press that listed a pad links it once the pad has let it go, however
   * long it was held, and the device Windows keeps links nothing. A press records its link even
   * where the ids link the two already, and the link lasts while both stay connected: a later
   * press never moves it, whatever other pads of the model come, so a press one reading missed
   * cannot take it to another pad. */
  #decideLink(controller: Controller, control: string, t: Micros): void {
    if (this.#byId.get(controller.info.id) !== controller) return;
    const same = this.#sameIds(controller);
    if (!same) return;
    const deciding = controller.info.source;
    /** When a press of the control through `kind` is this press: either side of it through the
     * deciding reading's source, and across the sources only where the Gamepad API's comes after
     * WebHID's, or a moment before. */
    const near = (kind: SourceKind): [Micros, Micros] => {
      if (kind === deciding) return [t - SAME_PRESS_US, t + SAME_PRESS_US];
      return kind === 'webhid'
        ? [t - SAME_PRESS_US, t + STAMP_SLACK_US]
        : [t - STAMP_SLACK_US, t + SAME_PRESS_US];
    };
    const pressesNear = (c: Controller) => {
      const [from, to] = near(c.info.source);
      return (c.pressTimes[control] ?? []).filter((at) => at >= from && at <= to);
    };
    const polled = same.polled.filter((c) => pressesNear(c).length > 0);
    const hid = same.hid.filter((c) => pressesNear(c).length > 0);
    if (polled.length !== 1 || hid.length !== 1) return;
    const [a, b] = [polled[0], hid[0]];
    if (this.links[a.info.id] !== undefined || this.links[b.info.id] !== undefined) return;
    if (!a.changed && pressesNear(a).every((at) => at <= a.listedAt + 1)) {
      a.undecided.push({ by: controller, control, t });
      return;
    }
    this.links[a.info.id] = b.info.id;
    this.links[b.info.id] = a.info.id;
  }

  /** Forgets the link a reading has, from both its ends. */
  #unlink(id: DeviceId): void {
    const linked = this.links[id];
    if (linked === undefined) return;
    delete this.links[id];
    delete this.links[linked];
  }

  /** Pairs a press with the same press through the pad's other source, and keeps how much later
   * the Gamepad API saw it. Both sources give page times, so no clock offset is needed. */
  #pair(controller: Controller, control: string, t: Micros): void {
    const twin = this.twinOf(controller);
    const other = twin?.pressedAt[control];
    if (!twin || other === undefined || Math.abs(t - other) > SAME_PRESS_US) {
      controller.pressedAt[control] = t;
      if (twin && controller.following && t > controller.following.since) {
        this.#awaitFollowing(controller, control, t);
      }
      return;
    }
    delete twin.pressedAt[control];
    const [hid, hidT, polledT] =
      controller.info.source === 'webhid' ? [controller, t, other] : [twin, other, t];
    hid.delays = [...hid.delays.slice(1 - DELAYS_KEPT), polledT - hidT];
    const following = hid.following;
    if (following && hidT > following.since) {
      hid.following = { ...following, followed: following.followed + 1 };
    }
  }

  /** Counts a press WebHID saw on a switched pad as missed by the Gamepad API, should it not see
   * it within SAME_PRESS_US. */
  #awaitFollowing(hid: Controller, control: string, t: Micros): void {
    setTimeout(() => {
      const following = hid.following;
      // Paired since, and so taken from what waits; or a later press of it took its place.
      if (!following || hid.pressedAt[control] !== t) return;
      delete hid.pressedAt[control];
      hid.following = { ...following, missed: following.missed + 1 };
    }, SAME_PRESS_US / 1000);
  }

  /** Shows the details again if this browser had them shown. Called after the page mounts, since
   * pages are prerendered in Node, which has no storage. */
  restoreDetails(): void {
    try {
      this.details = localStorage.getItem(DETAILS_KEY) === '1';
    } catch {
      // Storage can be blocked; the details then start hidden, as they do for everyone.
    }
  }

  toggleDetails(): void {
    this.details = !this.details;
    try {
      if (this.details) localStorage.setItem(DETAILS_KEY, '1');
      else localStorage.removeItem(DETAILS_KEY);
    } catch {
      // Not remembered, then; the toggle still works for this visit.
    }
    const kind = this.details ? 'details_shown' : 'details_hidden';
    this.announcements.push({ id: this.#announced++, kind });
    if (this.announcements.length > ANNOUNCEMENTS_KEPT) this.announcements.shift();
  }

  /** Times the reports a batch carries, where the source passes on every one: WebHID sends each
   * report raw, and the engine, while its stream is full, a row for each. When `onReport` is
   * subscribed, replays the batch's button and axis changes chronologically against each report's
   * timestamp so multi-report batches never leak later input onto earlier cells. */
  #time(
    controller: Controller,
    batch: InputBatch,
    snap?: { pressed: boolean[]; axes: number[] }
  ): void {
    const { source, stream, capabilities } = controller.info;
    if (capabilities.reportRate !== 'reports') return;
    const onReport = controller.onReport;
    const buttons = batch.buttons;
    const axesRows = batch.axes;
    let bi = 0;
    let ai = 0;
    const advanceTo = (t: Micros): void => {
      if (!snap) return;
      while (bi < buttons.length && buttons[bi][0] <= t) {
        snap.pressed[buttons[bi][1]] = buttons[bi][2] === 1;
        bi++;
      }
      while (ai < axesRows.length && axesRows[ai][0] <= t) {
        const row = axesRows[ai];
        for (let k = 1; k < row.length; k++) snap.axes[k - 1] = row[k];
        ai++;
      }
    };
    if (source === 'webhid') {
      for (const report of batch.reports ?? []) {
        controller.intervals.add(report.t);
        if (onReport) {
          advanceTo(report.t);
          onReport(report.t, report.id, report.data, snap?.pressed, snap?.axes);
        }
      }
    } else if (source === 'engine' && stream === 'full') {
      for (const row of axesRows) {
        controller.intervals.add(row[0]);
        if (onReport) {
          advanceTo(row[0]);
          onReport(row[0], undefined, undefined, snap?.pressed, snap?.axes);
        }
      }
    }
  }

  /** Says a controller came or went, by the name the screen gives it now, so call it while the
   * controller is still among `devices`. */
  #announce(kind: 'connected' | 'disconnected', controller: Controller): void {
    const { name, reported } = controller.info;
    const xinput = reported?.xinput === true;
    this.announcements.push({
      id: this.#announced++,
      kind,
      name,
      xinput,
      number: this.numberOf(controller),
      numbered: this.numbered(controller),
      source: controller.info.source,
      keyboard: controller.info.keyboard === true
    });
    if (this.announcements.length > ANNOUNCEMENTS_KEPT) this.announcements.shift();
  }

  changed(device: DeviceInfo, state: DeviceState): void {
    const controller = this.#byId.get(device.id);
    if (!controller) return;
    // Switched to its full report while WebHID read it: whether the Gamepad API still follows it
    // is counted from now (see Comparison view).
    const switched = device.source === 'webhid' && reduced(controller.info) && !reduced(device);
    controller.reset(device, state);
    if (switched) controller.following = { since: state.t, followed: 0, missed: 0 };
  }

  /** Toggles the details for a sequence one controller completed at `t`, unless it is the same
   * sequence another source already toggled them for, seen through this one. */
  #sequenceEntered(controller: Controller, t: Micros): void {
    const last = this.#toggled;
    if (last && last.by !== controller && Math.abs(t - last.t) < SAME_SEQUENCE_US) return;
    this.#toggled = { by: controller, t };
    this.toggleDetails();
  }

  input(batch: InputBatch): void {
    const controller = this.#byId.get(batch.device);
    if (!controller) return;
    // Once the fighting-game test's code is in, every pad gets a matcher, from what it holds then.
    const { Matcher } = this.fightingTest;
    if (Matcher && !controller.motions) controller.followMotions(new Matcher());
    // The shoot 'em up test reads every row and d-pad press of the pad it watches, the
    // first-person shooter test every row, and the racing test every row and motion row.
    const { dodgeTest, shooterTest, racingTest } = this;
    const watched = controller.info.id;
    controller.dodge = dodgeTest.device === watched ? dodgeTest.readings : undefined;
    controller.shooter = shooterTest?.device === watched ? shooterTest.readings : undefined;
    controller.racing = racingTest?.device === watched ? racingTest.readings : undefined;
    const before = controller.lastInput;
    const snap = controller.onReport
      ? { pressed: [...controller.pressed], axes: [...controller.axes] }
      : undefined;
    let pressedAt: Micros | undefined;
    const { buttons } = batch;
    for (const [i, [t, index, value]] of buttons.entries()) {
      const id = controller.info.buttons[index].id;
      controller.pressed[index] = value === 1;
      const direction = DPAD[id];
      if (direction) {
        controller.motions?.dpad(direction, value === 1, t);
        controller.dodge?.dpad(direction, value === 1);
      }
      controller.count(id, value === 1, t);
      // A report's changes share its time, and the SOCD check reads them all together.
      if (buttons[i + 1]?.[0] !== t) controller.settle();
      if (value !== 1) continue;
      pressedAt = t;
      if (t <= controller.listedAt + 1) controller.listedHolding.push(id);
      this.#linkByPress(controller, id, t);
      this.#pair(controller, id, t);
      if (controller.secret.press(controller.info.buttons[index].id, t)) {
        this.#sequenceEntered(controller, t);
      }
    }
    controller.changeCount = batch.firstChange + batch.buttons.length;
    // The Gamepad API source declares a pad at rest just before its listing, and delivers what the
    // listing held a microsecond later, as changes, so only what comes after that is a change.
    if (!controller.changed && changesAfter(batch, controller.listedAt + 1)) {
      controller.changed = true;
      // The presses its listing left undecided, whose windows have passed, are decided now.
      for (const { by, control, t } of controller.undecided.splice(0)) {
        this.#decideLink(by, control, t);
      }
    }
    controller.takeRows(batch.axes);
    // A press is input too, the latest of it or the rows'.
    if (pressedAt !== undefined && pressedAt > (controller.lastInput ?? -Infinity)) {
      controller.lastInput = pressedAt;
    }
    if (controller.lastInput !== before && controller.lastInput !== undefined) {
      this.lastInput = { device: batch.device, t: controller.lastInput };
    }
    controller.takeExtras(batch);
    this.#time(controller, batch, snap);
    // The fighting-game test finds commands and keeps the history only on the pad it watches, and
    // reads them for the way its fighter faces.
    const test = this.fightingTest;
    const { motions } = controller;
    if (motions) {
      const watched = test.device === controller.info.id;
      motions.facingLeft = test.facingLeft;
      motions.watching = watched;
      for (const press of motions.flush()) test.take(press);
      if (watched) test.follow(motions);
    }
    for (const report of batch.reports ?? []) {
      controller.reports.set(report.id, report);
      controller.recorder?.(report);
    }
  }

  rate(measurement: RateMeasurement): void {
    const controller = this.#byId.get(measurement.device);
    if (!controller) return;
    // A rate counts towards the highest once two readings in a row reach it. One reading alone can
    // be a count that jumped rather than a rate the pad keeps: the engine counts an XInput pad's
    // packet number, and a 1 kHz pad once read as 4,000 Hz for a single second.
    const before = controller.rate;
    controller.rate = measurement;
    if (before) {
      const kept = Math.min(before.hz, measurement.hz);
      controller.rateHighest = Math.max(controller.rateHighest ?? 0, kept);
    }
  }

  // After a gap the next state cannot be read against the old one. One a hidden page, or one out
  // of focus, caused is said on the stage, since what was pressed then is not counted.
  gap(gap: InputGap): void {
    const controller = this.#byId.get(gap.device);
    if (!controller) return;
    controller.lose(gap.lost);
    if (gap.cause && gap.to - gap.from >= HIDDEN_NOTICE_US) {
      controller.hidden = { from: gap.from, to: gap.to, cause: gap.cause };
    }
  }

  /** Dismisses the notice of the hidden page, for every pad it was about. */
  dismissHidden(): void {
    for (const controller of this.devices) controller.hidden = undefined;
  }

  /**
   * A reading goes. Where its source keeps listening for it, as WebHID does for a pad gone silent,
   * which may only have paused, as a DualSense on a Mac can for a second or two, it lets go what it
   * held and stays for RETURN_MS: should the pad's next reading, `next`, come within it, that
   * reading takes its place (see #follow), so the pad never leaves the screen, and the cards open
   * for it stay; otherwise it goes then.
   */
  disconnected(device: DeviceId, t: Micros, next?: DeviceId): void {
    const controller = this.#byId.get(device);
    if (!controller) return;
    if (next === undefined) {
      this.#remove(controller);
      return;
    }
    this.#release(controller, t);
    const timer = setTimeout(() => {
      this.#returning.delete(next);
      this.#remove(controller);
    }, RETURN_MS);
    this.#returning.set(next, { controller, timer });
  }

  #remove(controller: Controller): void {
    const device = controller.info.id;
    if (this.#byId.get(device) !== controller) return;
    // Named as the screen names it up to now, before it goes.
    this.#announce('disconnected', controller);
    this.#byId.delete(device);
    // Taken out of the list in place, rather than by a new list: a teardown that reads what is
    // derived from the list, as a test card closing with its pad reads the pad, has Svelte run it
    // again against the list as it was, and what is derived then follows only what that run read.
    // A new list here would leave the stage's pads following the old one, missing the next to come.
    this.devices.splice(this.devices.indexOf(controller), 1);
    this.#unlink(device);
  }

  /** Lets go at `t` the buttons a reading holds, as its source's disconnect says they are. */
  #release(controller: Controller, t: Micros): void {
    const buttons: ButtonChange[] = [];
    controller.pressed.forEach((down, index) => {
      if (down) buttons.push([t, index, 0]);
    });
    if (buttons.length === 0) return;
    this.input({
      device: controller.info.id,
      firstChange: controller.changeCount,
      buttons,
      axes: []
    });
  }

  /** Has a pad's new reading take the place of `before`, the one that went a moment ago (see
   * disconnected): in the list, under its number, as the same pad, and in its link, unannounced,
   * since the pad never left; and tells whatever keeps something by a reading's id (see onFollow),
   * so the screen stays on the pad and what was set on it follows. */
  #follow(before: Controller, device: DeviceInfo, state: DeviceState): void {
    const from = before.info.id;
    const controller = new Controller(device, state, before.number, before.pad);
    this.#byId.delete(from);
    this.#byId.set(device.id, controller);
    this.devices[this.devices.indexOf(before)] = controller;
    const twin = this.links[from];
    if (twin !== undefined) {
      delete this.links[from];
      this.links[device.id] = twin;
      this.links[twin] = device.id;
    }
    for (const follower of this.#followers) follower(from, device);
  }

  /** Tells `follower` of each reading that takes the place of another of its pad, as it does (see
   * disconnected): the id of the one it replaces, and its own description. Returns what stops
   * telling it. */
  onFollow(follower: (from: DeviceId, to: DeviceInfo) => void): () => void {
    this.#followers.add(follower);
    return () => this.#followers.delete(follower);
  }

  status(kind: SourceKind, status: SourceStatus): void {
    this.sources[kind] = status;
  }
}

/** The root layout makes one Controllers and every page reads it from here, so moving between
 * pages keeps what the sources have delivered. */
export const [getControllers, setControllers] = createContext<Controllers>();
