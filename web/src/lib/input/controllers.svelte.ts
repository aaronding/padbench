// What the UI shows about the controllers: a sink every source feeds, holding its results in
// Svelte state. Presses are not the hot path, so each button's pressed state is reactive on its
// own and only that button's element updates, and so is each trigger's, which changes only when
// the trigger is pressed or released. Axis values arrive up to hundreds of times a second and
// stay in plain arrays outside reactivity; whatever draws them reads them on its own frame.

import { createContext } from 'svelte';
import type { DodgeReadings } from '$lib/model/dodge';
import { ReportIntervals } from '$lib/model/intervals';
import { motionUnits } from '$lib/model/motion';
import { MotionHistory } from '$lib/model/motion-history';
import { ATTACKS, MotionInput } from '$lib/model/motions';
import type { RhythmReadings } from '$lib/model/rhythm';
import { SecretSequence } from '$lib/model/secret';
import { DPAD_IDS, SocdCheck, type Direction, type Held } from '$lib/model/socd';
import { PadStats } from '$lib/model/stats';
import { TriggerState } from '$lib/model/triggers';
import type {
  AxisRow,
  BatteryState,
  DeviceId,
  DeviceInfo,
  DeviceState,
  InputBatch,
  InputGap,
  InputSink,
  Micros,
  RateMeasurement,
  RawReport,
  SourceKind,
  SourceStatus
} from './contract';
import { normalizeAxis } from './contract';
import { DodgeTest } from './dodge-test.svelte';
import { MotionTest } from './motion-test.svelte';
import { OpenWorldTest, type OpenWorldReadings } from './openworld-test.svelte';
import { RacingTest, type RacingReadings } from './racing-test.svelte';
import { RhythmTest } from './rhythm-test.svelte';
import { ShooterTest, type ShooterReadings } from './shooter-test.svelte';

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
  /** The control last pressed, and when, by which a press seen through the pad's other source
   * links its two readings (see Controllers.#linkByPress). Not reactive. */
  lastPress: { control: string; t: Micros } | undefined;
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
  /** The latest touch and motion values, a row's without its time, and the battery's reading,
   * from a device that declares them. Set once a batch, for the debugging details until their
   * panels come (milestone 6). */
  touch: readonly number[] | undefined = $state.raw();
  motion: readonly number[] | undefined = $state.raw();
  battery: BatteryState | undefined = $state.raw();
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
  /** Watches this pad's presses for the sequence that shows the details. Not reactive. */
  readonly secret = new SecretSequence();
  /** What padbench measures of the pad as it is used: presses, chatter, the sticks' reach and
   * drift, the axes' ranges and the pad's turn. Not reactive; `version` moves on when a press or a
   * bounce changes what the tiles show. */
  readonly stats = new PadStats();
  /** The time between reports, from a source that passes on every report's time: WebHID, and
   * the engine while it sends the full stream. Not reactive; the Timing tab reads it. */
  readonly intervals = new ReportIntervals();
  /** The last few seconds of the motion sensors, in their units, for the Motion tab's traces.
   * Not reactive; the traces read it on their own frame. */
  readonly motionHistory = new MotionHistory();
  /** Follows the directions and attacks for the motion test. Not reactive. */
  readonly motions = new MotionInput();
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
  version = $state(0);
  #sticks: Sticks;
  /** Where the left stick's axis across and the triggers are among the axes, or -1. */
  #leftX: number;
  #leftTrigger: number;
  #rightTrigger: number;
  /** What the shooter, racing and open-world tests read from every row, the rhythm test from
   * every press, and the shoot 'em up test from both, while they watch this pad. Not reactive. */
  shooter: ShooterReadings | undefined;
  racing: RacingReadings | undefined;
  openWorld: OpenWorldReadings | undefined;
  rhythm: RhythmReadings | undefined;
  dodge: DodgeReadings | undefined;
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

  constructor(info: DeviceInfo, state: DeviceState, number: number) {
    this.number = number;
    this.info = $state.raw(info);
    this.#sticks = sticksOf(info);
    this.#leftX = info.axes.findIndex((axis) => axis.id === 'leftx');
    this.#leftTrigger = info.axes.findIndex((axis) => axis.id === 'left_trigger');
    this.#rightTrigger = info.axes.findIndex((axis) => axis.id === 'right_trigger');
    this.#dpad = dpadOf(info);
    this.pressed = $state(heldButtons(info, state));
    this.#triggerState = new TriggerState(info.axes, state.axes);
    this.triggers = $state(pressedTriggers(info, this.#triggerState));
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
    this.#takeExtras(state);
    this.#pushes(state.axes.map((v, i) => normalizeAxis(info.axes[i], v)));
  }

  /** Takes the touch, motion and battery a device's state gives, or none. */
  #takeExtras(state: DeviceState): void {
    this.touch = state.touch;
    this.motion = state.motion;
    this.battery = state.battery;
  }

  /** Takes a new description and an authoritative state, replacing what was built up. A trigger
   * resting between the thresholds keeps what it was, unless input was lost before the state. */
  reset(info: DeviceInfo, state: DeviceState): void {
    this.info = info;
    this.#sticks = sticksOf(info);
    this.#leftX = info.axes.findIndex((axis) => axis.id === 'leftx');
    this.#leftTrigger = info.axes.findIndex((axis) => axis.id === 'left_trigger');
    this.#rightTrigger = info.axes.findIndex((axis) => axis.id === 'right_trigger');
    this.#dpad = dpadOf(info);
    this.pressed = heldButtons(info, state);
    const previous = this.#lost ? undefined : this.#triggerState;
    this.#lost = false;
    this.#triggerState = new TriggerState(info.axes, state.axes, previous);
    this.triggers = pressedTriggers(info, this.#triggerState);
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
    this.#takeExtras(state);
    this.#pushes(state.axes.map((v, i) => normalizeAxis(info.axes[i], v)));
    // A new description can mean other reports, such as a Bluetooth pad's full ones.
    this.reports.clear();
    // Or another stream, whose rows are counted afresh.
    this.#axisRows.reset();
    this.intervals.reset();
    this.motionHistory.clear();
    this.#motionRows.reset();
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

  /** Takes a batch's touch and motion rows and battery reading: only the latest of each is
   * kept, and the motion rows are counted. */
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
        const { gyro, accel } = motionUnits(row.slice(1), ranges.gyroRange, ranges.accelRange);
        // The gyroscope's y turns about the axis gravity is on while the pad lies flat.
        this.stats.turn(gyro[1], row[0]);
        this.shooter?.gyro.sample(gyro, row[0]);
        this.motionHistory.add(row[0], gyro, accel);
      }
      this.motion = motion[motion.length - 1].slice(1);
    }
    if (batch.battery) this.battery = { level: batch.battery.level, status: batch.battery.status };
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

  /** Counts a control's press or release at `t`; a release changes what is shown only when it
   * makes the control's shortest press. */
  count(control: string, down: boolean, t: Micros): void {
    if (!down) {
      this.motions.release(control, t);
      if (this.stats.release(control, t)) this.version++;
      return;
    }
    if (ATTACKS.has(control)) this.#marker = true;
    this.stats.press(control, t);
    this.motions.press(control, t);
    this.rhythm?.press(control, t);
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
    if (this.#pushes(values)) this.lastInput = row[0];
    const { left, right } = this.#sticks;
    if (left) {
      this.stats.left.sample(values[left[0]], values[left[1]], row[0]);
      this.motions.stick(values[left[0]], values[left[1]], row[0]);
    }
    if (right) this.stats.right.sample(values[right[0]], values[right[1]], row[0]);
    // Only while a test watches the pad, and with nothing allocated, as this runs for every row.
    const { shooter, racing, openWorld, dodge } = this;
    if (!shooter && !racing && !openWorld && !dodge) return;
    const rt = this.#rightTrigger;
    const lt = this.#leftTrigger;
    const lx = this.#leftX;
    const pull = rt >= 0 ? values[rt] : undefined;
    shooter?.sample(right && values[right[0]], right && values[right[1]], pull, row[0]);
    racing?.sample(
      lx >= 0 ? values[lx] : undefined,
      pull,
      lt >= 0 ? values[lt] : undefined,
      row[0]
    );
    openWorld?.sample(
      left && values[left[0]],
      left && values[left[1]],
      right && values[right[0]],
      right && values[right[1]]
    );
    dodge?.sample(
      left && values[left[0]],
      left && values[left[1]],
      right && values[right[0]],
      right && values[right[1]],
      row[0]
    );
  }
}

/** The d-pad's buttons, by the direction each gives the motion test. */
const DPAD: Record<string, 'up' | 'down' | 'left' | 'right' | undefined> = {
  dpad_up: 'up',
  dpad_down: 'down',
  dpad_left: 'left',
  dpad_right: 'right'
};

/** Two devices a source reports under one name, which only a number tells apart. */
function sameName(a: DeviceInfo, b: DeviceInfo): boolean {
  return a.source === b.source && a.name === b.name;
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
      /** The controller's number, shown when it is above 1. */
      number: number;
      /** The source it came through, since a pad WebHID starts or stops reading is the same
       * pad the Gamepad API still reads. */
      source: SourceKind;
      /** The keyboard, read as a controller, which has no name of its own. */
      keyboard: boolean;
    }
  | { id: number; kind: 'details_shown' | 'details_hidden' };

/** Where the page remembers, in this browser only, that the debugging details are shown. */
const DETAILS_KEY = 'padbench.details';

/** Two sources' presses of one control this close together, in microseconds, are one press. */
const SAME_PRESS_US = 250_000;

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

export class Controllers implements InputSink {
  /** Connected devices, in the order they connected, from every source. */
  devices: Controller[] = $state([]);
  /** Each running source's status, by kind. The page can run several at once: the Gamepad API,
   * and WebHID beside it. */
  sources: Partial<Record<SourceKind, SourceStatus>> = $state({});
  /** The latest announcements, oldest first. */
  announcements: Announcement[] = $state([]);
  /** Whether the debugging details, such as what each source reported, are shown. Off until a
   * pad presses A B X Y Y B A (see SecretSequence), then remembered in this browser. */
  details = $state(false);
  /** The latest input on any controller (see `Controller.lastInput`): which, and when. A new
   * object each time, so whatever follows input, such as choosing the controller it came from,
   * sees it again. */
  lastInput: { device: DeviceId; t: Micros } | undefined = $state.raw();
  /** The pads whose Gamepad API and WebHID readings input linked, each reading to the other's,
   * where their ids could not (see linkOf). */
  links: Record<DeviceId, DeviceId> = $state({});
  /** The motion test: the pad it watches, the motions performed and its input history. */
  readonly motionTest = new MotionTest();
  /** The shooter test: the pad it watches, its readings and its games. */
  readonly shooterTest = new ShooterTest();
  /** The racing test: the pad it watches, its readings and its exercises. */
  readonly racingTest = new RacingTest();
  /** The open-world test: the pad it watches, its readings and its exercises. */
  readonly openWorldTest = new OpenWorldTest();
  /** The rhythm test: the pad it watches and its taps. */
  readonly rhythmTest = new RhythmTest();
  /** The shoot 'em up test: the pad it watches, its readings and its game. */
  readonly dodgeTest = new DodgeTest();

  // An index for the sources' calls, never read by a component: `devices` is what they watch.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #byId = new Map<DeviceId, Controller>();
  #announced = 0;
  /** Which controller last toggled the details, and when. */
  #toggled: { by: Controller; t: Micros } | undefined;

  connected(device: DeviceInfo, state: DeviceState): void {
    // The lowest number no connected pad of the same name from the same source has, so two
    // unnamed pads, or two of one model, can be told apart within what one source shows; a pad
    // keeps its number while it stays connected. Each source numbers its own pads, so one pad
    // read by two sources is not "2" through the second, but two pads of one model can be
    // numbered differently by each: numbers do not say which pad is which across sources, which
    // linking them (the comparison view) will.
    const taken = this.devices.filter((c) => sameName(c.info, device)).map((c) => c.number);
    let number = 1;
    while (taken.includes(number)) number++;
    const controller = new Controller(device, state, number);
    // A pad its ids linked stays linked when another of its model comes, whose ids it then
    // shares.
    const same = this.#sameIds(controller);
    if (same?.hid.length === 1 && same.polled.length === 1) {
      const [hid, polled] = [same.hid[0].info.id, same.polled[0].info.id];
      this.links[hid] ??= polled;
      this.links[polled] ??= hid;
    }
    this.#byId.set(device.id, controller);
    this.devices.push(controller);
    this.#announce('connected', controller);
  }

  /** Whether a controller's name needs its number to tell it from another connected one. */
  numbered(controller: Controller): boolean {
    return (
      controller.number > 1 ||
      this.devices.some((c) => c !== controller && sameName(c.info, controller.info))
    );
  }

  /** The connected readings that could be the same pad as `controller` through either source, the
   * Gamepad API or WebHID: those with its vendor and product id, itself included. */
  #sameIds(controller: Controller): { polled: Controller[]; hid: Controller[] } | undefined {
    const { vendor, product, source } = controller.info;
    if (vendor === undefined || product === undefined) return undefined;
    if (source !== 'gamepad' && source !== 'webhid') return undefined;
    const readings = (kind: SourceKind) =>
      this.devices.filter(
        (c) => c.info.source === kind && c.info.vendor === vendor && c.info.product === product
      );
    return { polled: readings('gamepad'), hid: readings('webhid') };
  }

  /** The same pad through its other source (docs/plan.md, WebHID: opt-in, pad by pad): linked by
   * vendor and product id while one connected pad in each source has them, and otherwise, or
   * where a press shows the ids wrong, by a press seen through both (see #linkByPress), for as
   * long as both stay connected. */
  linkOf(controller: Controller): Controller | undefined {
    const linked = this.links[controller.info.id];
    if (linked !== undefined) return this.#byId.get(linked);
    const same = this.#sameIds(controller);
    if (!same || same.hid.length !== 1 || same.polled.length !== 1) return undefined;
    return controller.info.source === 'webhid' ? same.polled[0] : same.hid[0];
  }

  /** Whether another pad shares `controller`'s ids, so its readings wait for a press to link them:
   * two of one model, such as two DualSenses. */
  matchesOthers(controller: Controller): boolean {
    const same = this.#sameIds(controller);
    return same !== undefined && (same.hid.length > 1 || same.polled.length > 1);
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

  /** Whether a WebHID reading waits, unseen, for its Gamepad API reading: one whose ids a pad the
   * Gamepad API reads has, not yet linked to it, so the pad never shows twice. */
  heldBack(controller: Controller): boolean {
    if (controller.info.source !== 'webhid' || this.linkOf(controller)) return false;
    return (this.#sameIds(controller)?.polled.length ?? 0) > 0;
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

  /** Links a reading to the same pad's through its other source by a press of `control` at `t`:
   * the same control pressed through exactly one reading with its ids through the other source
   * within SAME_PRESS_US, and through no other reading with them through its own, so two pads
   * used at once are never taken for one. A control, rather than any input, so a stick resting at
   * the edge of its travel on another pad cannot spoil it, and the window the comparison's, since
   * the Gamepad API can see a press well after WebHID does. A press that clear outweighs ids, so
   * it also mends a link the ids made between two pads, as when one pad was approved for WebHID
   * while the Gamepad API listed only the other. Either reading's press can come second, so each
   * one checks. */
  #linkByPress(controller: Controller, control: string, t: Micros): void {
    controller.lastPress = { control, t };
    const same = this.#sameIds(controller);
    if (!same) return;
    const pressed = (c: Controller) =>
      c.lastPress?.control === control && Math.abs(c.lastPress.t - t) <= SAME_PRESS_US;
    const [own, other] =
      controller.info.source === 'webhid' ? [same.hid, same.polled] : [same.polled, same.hid];
    if (own.some((c) => c !== controller && pressed(c))) return;
    const found = other.filter(pressed);
    if (found.length !== 1 || this.linkOf(controller) === found[0]) return;
    this.#unlink(controller.info.id);
    this.#unlink(found[0].info.id);
    this.links[controller.info.id] = found[0].info.id;
    this.links[found[0].info.id] = controller.info.id;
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
      return;
    }
    delete twin.pressedAt[control];
    const [hid, hidT, polledT] =
      controller.info.source === 'webhid' ? [controller, t, other] : [twin, other, t];
    hid.delays = [...hid.delays.slice(1 - DELAYS_KEPT), polledT - hidT];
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
   * report raw, and the engine, while its stream is full, a row for each. */
  #time(controller: Controller, batch: InputBatch): void {
    const { source, stream, capabilities } = controller.info;
    if (capabilities.reportRate !== 'reports') return;
    if (source === 'webhid') {
      for (const report of batch.reports ?? []) controller.intervals.add(report.t);
    } else if (source === 'engine' && stream === 'full') {
      for (const row of batch.axes) controller.intervals.add(row[0]);
    }
  }

  #announce(kind: 'connected' | 'disconnected', controller: Controller): void {
    const { name, reported } = controller.info;
    const xinput = reported?.xinput === true;
    this.announcements.push({
      id: this.#announced++,
      kind,
      name,
      xinput,
      number: controller.number,
      source: controller.info.source,
      keyboard: controller.info.keyboard === true
    });
    if (this.announcements.length > ANNOUNCEMENTS_KEPT) this.announcements.shift();
  }

  changed(device: DeviceInfo, state: DeviceState): void {
    this.#byId.get(device.id)?.reset(device, state);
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
    // The tests read every row, or every press, of the pad they watch.
    const { shooterTest, racingTest, openWorldTest, rhythmTest, dodgeTest } = this;
    const id = controller.info.id;
    controller.shooter = shooterTest.device === id ? shooterTest.readings : undefined;
    controller.racing = racingTest.device === id ? racingTest.readings : undefined;
    controller.openWorld = openWorldTest.device === id ? openWorldTest.readings : undefined;
    controller.rhythm = rhythmTest.device === id ? rhythmTest.readings : undefined;
    controller.dodge = dodgeTest.device === id ? dodgeTest.readings : undefined;
    const before = controller.lastInput;
    let pressedAt: Micros | undefined;
    const { buttons } = batch;
    for (const [i, [t, index, value]] of buttons.entries()) {
      const id = controller.info.buttons[index].id;
      controller.pressed[index] = value === 1;
      const direction = DPAD[id];
      if (direction) {
        controller.motions.dpad(direction, value === 1, t);
        controller.dodge?.dpad(direction, value === 1);
      }
      controller.count(id, value === 1, t);
      // A report's changes share its time, and the SOCD check reads them all together.
      if (buttons[i + 1]?.[0] !== t) controller.settle();
      if (value !== 1) continue;
      pressedAt = t;
      this.#linkByPress(controller, id, t);
      this.#pair(controller, id, t);
      if (controller.secret.press(controller.info.buttons[index].id, t)) {
        this.#sequenceEntered(controller, t);
      }
    }
    controller.changeCount = batch.firstChange + batch.buttons.length;
    controller.takeRows(batch.axes);
    // A press is input too, the latest of it or the rows'.
    if (pressedAt !== undefined && pressedAt > (controller.lastInput ?? -Infinity)) {
      controller.lastInput = pressedAt;
    }
    if (controller.lastInput !== before && controller.lastInput !== undefined) {
      this.lastInput = { device: batch.device, t: controller.lastInput };
    }
    controller.takeExtras(batch);
    this.#time(controller, batch);
    // The motion test finds motions and keeps the history only on the pad it watches.
    const test = this.motionTest;
    const { motions } = controller;
    const watched = test.device === controller.info.id;
    motions.facingLeft = test.facingLeft;
    motions.watching = watched;
    for (const find of motions.flush()) test.record(find);
    if (watched) test.follow(motions);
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

  disconnected(device: DeviceId, t: Micros): void {
    void t;
    const controller = this.#byId.get(device);
    if (!controller) return;
    this.#byId.delete(device);
    this.devices = this.devices.filter((c) => c !== controller);
    this.#unlink(device);
    this.#announce('disconnected', controller);
  }

  status(kind: SourceKind, status: SourceStatus): void {
    this.sources[kind] = status;
  }
}

/** The root layout makes one Controllers and every page reads it from here, so moving between
 * pages keeps what the sources have delivered. */
export const [getControllers, setControllers] = createContext<Controllers>();
