// The check of every control (docs/plan.md, Sending a pad's details): a walk through a pad, one
// step at a time, while it is recorded for someone to read from afar. Each control the drawing
// shows is pressed, a trigger pulled until it counts as pressed, and then each stick is rolled
// round, which counts once it has gone past halfway in each of eight directions. A step done out
// of turn is ticked off all the same; Skip passes the step asked for, Back undoes the latest step
// done or skipped, and asks for it again, and Stop ends the check where it is.
//
// A pad whose source could only number its controls, as a browser numbers a pad it gives no
// standard layout, is mapped instead: each stick pushed right, then down, and each control the
// drawing shows pressed, or a trigger pulled and let go, and whichever numbered button or axis
// answers the step asked for is that control, which makes a map (input/control-map.ts). An axis
// answers once it has moved past halfway from where it rested as the check began; a trigger that
// answers with a button is taken as one that only clicks once it is let go with no axis moving.
// A button the pad has nothing left to answer, every numbered button and whole axis taken, is
// passed over as absent rather than asked for: the device Windows makes for an Xbox pad has no
// guide button.
//
// Fed every press, release and stick or axis reading the pad's controller takes while the check
// runs, so it allocates nothing.

import { NUMBERED_AXIS, NUMBERED_BUTTON } from '$lib/input/contract';
import type { ControlMap, NamedControl } from '$lib/input/control-map';
import type { StickSide } from './axes';
import type { Control } from './controls';
import type { ShownControl } from './labels';
import { REACHING_PAST } from './stats';
import { TRIGGERS } from './triggers';

/** A step of the check: a named control pressed, or a named stick rolled round; or, in a mapping,
 * a control the drawing shows found among the numbered ones, or a stick's axis found by pushing
 * the stick right or down. */
export type CheckStep =
  | { kind: 'control'; control: ShownControl }
  | { kind: 'stick'; side: StickSide }
  | { kind: 'find'; control: Control }
  | { kind: 'push'; side: StickSide; way: 'right' | 'down' };

/** A stick is rolled round once it has gone past REACHING_PAST in each of this many directions,
 * evenly round the circle. */
export const DIRECTIONS = 8;

/** How far, as a fraction of its travel either side, an axis moves from rest to answer a step. */
export const MOVED = 0.5;

/** `absent`: a mapping's step passed over, since the pad had no numbered control left to answer
 * it. */
export type StepState = 'waiting' | 'done' | 'skipped' | 'absent';

/** What answered a mapping's step: a numbered button, or a numbered axis, with where it rested
 * and where it went. */
export type Answer =
  | { kind: 'button'; numbered: string }
  | { kind: 'axis'; numbered: string; from: number; to: number };

/** The numbered controls a mapped pad has, as its source declares them. */
export interface Numbered {
  /** Its buttons' ids, by their index. */
  buttons: readonly string[];
  /** Its axes' ids, by their index. */
  axes: readonly string[];
  /** Whether each axis is declared resting at its minimum, by its index, so its readings run from
   * 0 at rest: one the source saw resting at -1, as a trigger does (input/gamepad-shape.ts). */
  resting?: readonly boolean[];
}

export class PadCheck {
  readonly steps: readonly CheckStep[];
  /** Whether it maps a pad whose controls are only numbered, rather than checks a named one. */
  readonly mapping: boolean;
  readonly #states: StepState[];
  /** Each step's index, by the control it waits for. */
  readonly #byControl = new Map<string, number>();
  /** Each stick's step, and the directions it has reached, by side. */
  readonly #sticks = new Map<StickSide, { step: number; reached: boolean[] }>();
  /** What answered each step of a mapping, by its index. */
  readonly #answers = new Map<number, Answer>();
  /** The numbered controls an answer took, which answer nothing else. */
  readonly #used = new Set<string>();
  /** The axes half taken by a trigger, as Windows puts two triggers on one axis, by the half
   * taken: only the other half answers, and only another trigger. */
  readonly #halves = new Map<string, '+' | '-'>();
  /** The steps whose answer took half an axis, rather than a whole numbered control. */
  readonly #tookHalf = new Set<number>();
  /** The steps done or skipped, in the order they were, which Back undoes from the end. */
  readonly #settled: number[] = [];
  /** The pad's numbered buttons' ids. */
  readonly #buttonIds: readonly string[] = [];
  /** Whether each of the pad's axes is a numbered one, by its index. */
  readonly #numberedAxes: boolean[] = [];
  readonly #axisIds: readonly string[] = [];
  /** The axes declared resting at their minimum, by id. */
  readonly #resting = new Set<string>();
  /** Where each axis rested as the mapping began, once its first reading came. */
  #rest: Float64Array | undefined;
  /** A button pressed on a trigger's step, which answers it once let go, unless an axis does
   * first. */
  #clicked: string | undefined;
  /** Whether Stop ended it before every step was done or skipped. */
  #stopped = false;

  /** A check of the named controls, in the screen's order, then the named sticks. */
  constructor(controls: readonly ShownControl[], sticks: readonly StickSide[]);
  /** A mapping of a pad whose controls are only numbered: its sticks, right then down, then the
   * controls the drawing shows that it does not name. */
  constructor(controls: readonly Control[], sticks: readonly StickSide[], numbered: Numbered);
  constructor(
    controls: readonly (ShownControl | Control)[],
    sticks: readonly StickSide[],
    numbered?: Numbered
  ) {
    this.mapping = numbered !== undefined;
    if (numbered) {
      this.steps = [
        ...sticks.flatMap((side): CheckStep[] => [
          { kind: 'push', side, way: 'right' },
          { kind: 'push', side, way: 'down' }
        ]),
        ...(controls as Control[]).map((control): CheckStep => ({ kind: 'find', control }))
      ];
      this.#buttonIds = numbered.buttons.filter((id) => NUMBERED_BUTTON.test(id));
      this.#axisIds = numbered.axes;
      this.#numberedAxes = numbered.axes.map((id) => NUMBERED_AXIS.test(id));
      numbered.axes.forEach((id, i) => numbered.resting?.[i] && this.#resting.add(id));
    } else {
      this.steps = [
        ...(controls as ShownControl[]).map((control): CheckStep => ({ kind: 'control', control })),
        ...sticks.map((side): CheckStep => ({ kind: 'stick', side }))
      ];
    }
    this.#states = this.steps.map(() => 'waiting');
    this.steps.forEach((step, i) => {
      if (step.kind === 'control') this.#byControl.set(step.control.control.id, i);
      else if (step.kind === 'stick') {
        this.#sticks.set(step.side, { step: i, reached: Array<boolean>(DIRECTIONS).fill(false) });
      }
    });
    this.#passAbsent();
  }

  /** Takes a press of a control, by its id, and returns whether it moved the check on. */
  press(control: string): boolean {
    if (this.#stopped) return false;
    if (!this.mapping) {
      const i = this.#byControl.get(control);
      return i !== undefined && this.#tick(i);
    }
    const i = this.current;
    if (i === undefined || !NUMBERED_BUTTON.test(control) || this.#used.has(control)) return false;
    const step = this.steps[i];
    if (step.kind !== 'find') return false;
    // A trigger may report a click beside its axis: the axis answers if it moves before the
    // button is let go.
    if (isTriggerControl(step.control)) {
      this.#clicked = control;
      return false;
    }
    return this.#answer(i, { kind: 'button', numbered: control });
  }

  /** Takes a release of a control, by its id, and returns whether it moved the check on. */
  release(control: string): boolean {
    if (this.#stopped || control !== this.#clicked) return false;
    this.#clicked = undefined;
    const i = this.current;
    return i !== undefined && this.#answer(i, { kind: 'button', numbered: control });
  }

  /** Takes a stick's reading, normalised, and returns whether it reached a direction it had not,
   * which ticks the stick's step off once it has reached them all. */
  stick(side: StickSide, x: number, y: number): boolean {
    const stick = this.#sticks.get(side);
    if (!stick || this.#stopped || this.#states[stick.step] !== 'waiting') return false;
    // Not Math.hypot, which allocates in V8.
    if (!(x * x + y * y > REACHING_PAST * REACHING_PAST)) return false;
    const turn = Math.atan2(y, x) / (2 * Math.PI);
    const direction = ((Math.round(turn * DIRECTIONS) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
    if (stick.reached[direction]) return false;
    stick.reached[direction] = true;
    if (stick.reached.every(Boolean)) this.#tick(stick.step);
    return true;
  }

  /** Takes a reading of every axis, normalised, by the axes' indices, and returns whether it
   * moved a mapping on: the numbered axis that moved furthest from rest, past MOVED, and answers
   * nothing yet, answers the step asked for. The first reading is where the axes rest. */
  axes(values: readonly number[]): boolean {
    if (!this.mapping || this.#stopped) return false;
    if (!this.#rest) {
      this.#rest = Float64Array.from(values);
      return false;
    }
    const i = this.current;
    if (i === undefined) return false;
    const step = this.steps[i];
    const trigger = step.kind === 'find' && isTriggerControl(step.control);
    let best = -1;
    let furthest = MOVED;
    for (let a = 0; a < values.length && a < this.#rest.length; a++) {
      const id = this.#axisIds[a];
      if (!this.#numberedAxes[a] || this.#used.has(id)) continue;
      const change = values[a] - this.#rest[a];
      const half = this.#halves.get(id);
      if (half !== undefined && (!trigger || (change > 0 ? '+' : '-') === half)) continue;
      const moved = Math.abs(change);
      if (moved > furthest) {
        furthest = moved;
        best = a;
      }
    }
    if (best < 0) return false;
    this.#clicked = undefined;
    return this.#answer(i, {
      kind: 'axis',
      numbered: this.#axisIds[best],
      from: this.#rest[best],
      to: values[best]
    });
  }

  /** How many of the eight directions a stick has reached. */
  reached(side: StickSide): number {
    return this.#sticks.get(side)?.reached.filter(Boolean).length ?? 0;
  }

  /** Passes the step asked for, for a control that does not respond. */
  skip(): void {
    if (this.#stopped) return;
    const i = this.current;
    if (i === undefined) return;
    this.#states[i] = 'skipped';
    this.#settled.push(i);
    this.#clicked = undefined;
    this.#passAbsent();
  }

  /** Whether Back has a step to undo. */
  get canGoBack(): boolean {
    return !this.over && this.#settled.length > 0;
  }

  /** Undoes the latest step done or skipped, so it is asked for again, and returns whether there
   * was one: its answer goes, with the numbered control or half an axis it took, which can answer
   * again; a stick rolled round starts again; and the steps passed over as absent since are
   * decided afresh. For a wrong press, which in a mapping takes that numbered button for the
   * control asked for. */
  back(): boolean {
    if (!this.canGoBack) return false;
    const i = this.#settled.pop()!;
    this.#states.forEach((state, at) => {
      if (state === 'absent') this.#states[at] = 'waiting';
    });
    this.#states[i] = 'waiting';
    const answer = this.#answers.get(i);
    if (answer) {
      this.#answers.delete(i);
      if (this.#tookHalf.delete(i)) this.#halves.delete(answer.numbered);
      else this.#used.delete(answer.numbered);
    }
    const step = this.steps[i];
    if (step.kind === 'stick') this.#sticks.get(step.side)?.reached.fill(false);
    this.#clicked = undefined;
    this.#passAbsent();
    return true;
  }

  state(i: number): StepState {
    return this.#states[i];
  }

  /** What answered a mapping's step. */
  answer(i: number): Answer | undefined {
    return this.#answers.get(i);
  }

  /** The step asked for: the first neither done nor skipped, or none once the check is over. */
  get current(): number | undefined {
    const i = this.#states.indexOf('waiting');
    return i < 0 ? undefined : i;
  }

  /** Ends the check where it is: the steps left stay undone. */
  stop(): void {
    this.#stopped = true;
  }

  /** Whether the check is over: every step done or skipped, or stopped. */
  get over(): boolean {
    return this.#stopped || this.current === undefined;
  }

  /** How many steps are done. */
  get done(): number {
    return this.#states.filter((state) => state === 'done').length;
  }

  /** How many steps are still to do. */
  get left(): number {
    return this.#states.filter((state) => state === 'waiting').length;
  }

  /** The steps passed with Skip, in order. */
  get skipped(): CheckStep[] {
    return this.steps.filter((_, i) => this.#states[i] === 'skipped');
  }

  /** The steps a mapping passed over, the pad having nothing left to answer them, in order. */
  get absent(): CheckStep[] {
    return this.steps.filter((_, i) => this.#states[i] === 'absent');
  }

  /**
   * The map a mapping's answers make: a control answered by a button is that button; a trigger
   * answered by an axis is the axis, resting at one end, or declared resting at its minimum, `~`
   * where it rested at its top, or half of it, `+` or `-`, where it rested in its middle, as
   * Windows puts two triggers on one axis; a
   * stick's axis runs right and down, `~` where it ran the other way. What a map cannot say, a
   * button answered by an axis, as a hat on one axis answers the d-pad, is left out, and listed by
   * `unmapped`.
   */
  map(): ControlMap {
    const map: Partial<Record<NamedControl, string>> = {};
    this.steps.forEach((step, i) => {
      const answer = this.#answers.get(i);
      if (!answer) return;
      if (step.kind === 'push') {
        if (answer.kind !== 'axis') return;
        const id = `${step.side}${step.way === 'right' ? 'x' : 'y'}` as NamedControl;
        map[id] = answer.to > answer.from ? answer.numbered : `${answer.numbered}~`;
      } else if (step.kind === 'find') {
        if (answer.kind === 'button') map[step.control] = answer.numbered;
        else if (isTriggerControl(step.control)) {
          map[step.control] = this.#resting.has(answer.numbered)
            ? answer.numbered
            : triggerAxis(answer);
        }
      }
    });
    return { map };
  }

  /** The controls a mapping found on an axis, which a map cannot name, with the axis's answer. */
  unmapped(): { control: Control; answer: Answer & { kind: 'axis' } }[] {
    const found: { control: Control; answer: Answer & { kind: 'axis' } }[] = [];
    this.steps.forEach((step, i) => {
      const answer = this.#answers.get(i);
      if (step.kind !== 'find' || answer?.kind !== 'axis' || isTriggerControl(step.control)) {
        return;
      }
      found.push({ control: step.control, answer });
    });
    return found;
  }

  #answer(i: number, answer: Answer): boolean {
    if (this.#states[i] !== 'waiting') return false;
    this.#answers.set(i, answer);
    const step = this.steps[i];
    const half =
      answer.kind === 'axis' &&
      step.kind === 'find' &&
      isTriggerControl(step.control) &&
      !this.#resting.has(answer.numbered) &&
      Math.abs(answer.from) < MOVED;
    // A trigger on half an axis leaves the other half to the other trigger; the second half taken
    // takes the whole.
    if (half && !this.#halves.has(answer.numbered)) {
      this.#halves.set(answer.numbered, answer.to > answer.from ? '+' : '-');
      this.#tookHalf.add(i);
    } else {
      this.#used.add(answer.numbered);
    }
    return this.#tick(i);
  }

  #tick(i: number): boolean {
    if (this.#states[i] !== 'waiting') return false;
    this.#states[i] = 'done';
    this.#settled.push(i);
    this.#passAbsent();
    return true;
  }

  /** Passes over the steps of a mapping, from the one asked for, that ask for a button the pad
   * has nothing left to answer: no numbered button, and no whole numbered axis, as a hat on one
   * answers the d-pad, that an earlier answer has not taken. A trigger's step is always asked
   * for, as is a stick's. */
  #passAbsent(): void {
    if (!this.mapping) return;
    for (let i = this.current; i !== undefined; i = this.current) {
      const step = this.steps[i];
      if (step.kind !== 'find' || isTriggerControl(step.control)) return;
      if (this.#buttonIds.some((id) => !this.#used.has(id))) return;
      const free = (id: string, a: number) =>
        this.#numberedAxes[a] && !this.#used.has(id) && !this.#halves.has(id);
      if (this.#axisIds.some(free)) return;
      this.#states[i] = 'absent';
    }
  }
}

function isTriggerControl(control: Control): boolean {
  return (TRIGGERS as readonly string[]).includes(control);
}

/** A trigger on an axis: the whole axis from the end it rested at, or half of it from its
 * middle. */
function triggerAxis({ numbered, from, to }: { numbered: string; from: number; to: number }) {
  if (Math.abs(from) >= MOVED) return from < 0 ? numbered : `${numbered}~`;
  return `${numbered}${to > from ? '+' : '-'}`;
}
