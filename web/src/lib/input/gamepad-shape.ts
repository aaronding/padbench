// What a pad with no standard layout gives beside its numbered controls (docs/plan.md, Model
// matching): a hat, which Chrome on Windows and macOS gives as one axis resting past -1 or 1, and
// Chrome and Firefox on Linux as the kernel does, as two axes; and the axes that rest at -1, as a
// trigger's do. The hat is read as the d-pad's four buttons, after the pad's own, and an axis
// resting at -1 is declared resting there, so it reads from 0. Only such pads need any of it, so
// the Gamepad API source (gamepad.ts) imports it once it has started, and the page's first paint
// never waits on it (docs/plan.md, Performance).

// Types alone come from the source, so this module brings nothing of the page's own with it.
import type { ButtonChange, Micros } from './contract';
import type { Layout, Pad } from './gamepad';

/** Past this either way, an axis is a hat switch at rest. Chrome gives a pad's hat as one axis,
 * scaled over its logical range as any axis is, so its positions run from -1 to 1 and the value it
 * sends while nothing is held lies past them: 1.29 for an eight-position hat that sends 8, 3.29 for
 * one that sends 15, where any other axis stays within a hair of its range. */
const HAT_AT_REST = 1.1;
/** The d-pad's buttons a hat gives, in the order of `hatDirections`'s bits, as the generic HID
 * decoder declares them. */
const DPAD = ['dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'] as const;
const UP = 1;
const RIGHT = 2;
const DOWN = 4;
const LEFT = 8;

/**
 * The d-pad's directions a hat given as one axis holds, as bits, up, right, down and left: its
 * positions clockwise from -1, up, to 1, up and left, read by the ranges Chromium reads the same
 * axis with for the pads it gives the standard layout (gamepad_standard_mappings.cc,
 * DpadFromAxis). A value past -1 or 1 is the hat at rest, and 0 holds nothing either, as Chrome
 * can give before a pad's first report.
 */
export function hatDirections(value: number): number {
  if (value === 0 || !(value >= -1 && value <= 1)) return 0;
  let bits = 0;
  if (value < -0.7 || value >= 0.95) bits |= UP;
  if (value >= -0.75 && value < -0.1) bits |= RIGHT;
  if (value >= -0.2 && value < 0.45) bits |= DOWN;
  if (value >= 0.4) bits |= LEFT;
  return bits;
}

/** A hat's directions from two axes, across and then down, each -1, 0 or 1, as Linux gives one. */
function crossDirections(x: number, y: number): number {
  return (y < -0.5 ? UP : 0) | (x > 0.5 ? RIGHT : 0) | (y > 0.5 ? DOWN : 0) | (x < -0.5 ? LEFT : 0);
}

/** Where a pad gives its hat: one axis, or on Linux two, across and down, each by its index in
 * `Gamepad.axes`. */
export type Hat = { axis: number } | { x: number; y: number };

/**
 * Whether the browser, as its `agent` tells, gives a pad's hat as the Linux kernel does, as two
 * axes, across and then down, each -1, 0 or 1: Chrome and Firefox on Linux, and Chrome on
 * ChromeOS, which read pads through the kernel's joystick devices (Chromium's
 * gamepad_device_linux.cc, Firefox's LinuxGamepad.cpp). Android puts a pad it does not know in
 * the standard order instead (see `ordersAsStandard`).
 */
export function hatOnTwoAxes(agent: string): boolean {
  return /Linux|CrOS/.test(agent) && !/Android/.test(agent);
}

/** Whether a value is one a hat's axis gives on Linux. */
function onCross(value: number): boolean {
  return value === -1 || value === 0 || value === 1;
}

/**
 * What a pad with no standard layout gives beside its numbered controls, from its snapshots: the
 * axes that rested at -1 as it was first read, as a trigger's do; and its hat. A hat is the first
 * axis seen past HAT_AT_REST either way, as Chrome gives one at rest, whether as the pad is first
 * read or later, as where Chrome reads 0 until its first report; or where `twoAxes` says the
 * browser gives a hat as the Linux kernel does (see `hatOnTwoAxes`), two axes side by side, across
 * and then down, that have only ever read -1, 0 and 1, each seen going from 0 to an end and back
 * with nothing between, where a stick passes through the values between. Two such axes that read
 * a value between after all, as a stick flicked between two frames could, are no hat, and never
 * become one again. A snapshot that changes none of it allocates nothing.
 */
export class PadShape {
  hat: Hat | undefined;
  readonly resting: ReadonlySet<number>;
  /** The latest snapshot's axes, or before the first, the pad at rest as it was declared: what a
   * declaration of the pad is made from. */
  readonly previous: Float64Array;
  /** The pad's layout with nothing of its shape. */
  readonly #base: Layout;
  readonly #twoAxes: boolean;
  /** For each axis, whether it has only read -1, 0 and 1 so far. */
  readonly #cross: Uint8Array;
  /** For each axis: 0, or 1 once it went from 0 to an end, then 2 once it came back to 0. */
  readonly #swing: Uint8Array;
  readonly #ruledOut = new Set<number>();

  constructor(base: Layout, axes: readonly number[], twoAxes: boolean) {
    this.#base = base;
    this.#twoAxes = twoAxes;
    const resting = new Set<number>();
    axes.forEach((value, i) => {
      if (Math.abs(value + 1) < 0.001) resting.add(i);
    });
    this.resting = resting;
    this.previous = Float64Array.from(axes, (_, i) => (resting.has(i) ? -1 : 0));
    this.#cross = new Uint8Array(axes.length).fill(1);
    this.#swing = new Uint8Array(axes.length);
    const found = axes.findIndex((value) => Math.abs(value) > HAT_AT_REST);
    if (found >= 0) this.hat = { axis: found };
  }

  /** The pad's layout with its shape: the d-pad's buttons after its own, from its hat, named by
   * the hat's axes, which it then lacks; and each axis that rested at -1 declared resting there,
   * as a trigger. */
  layout(): Layout {
    const base = this.#base;
    const { hat } = this;
    const hatAxes = !hat ? [] : 'axis' in hat ? [hat.axis] : [hat.x, hat.y];
    const layout: Layout = {
      buttons: [...base.buttons],
      axes: [],
      buttonSources: base.buttonSources,
      axisSources: []
    };
    if (hat) {
      for (const id of DPAD) {
        const across = id === 'dpad_left' || id === 'dpad_right';
        layout.buttons.push({ id, raw: `A${'axis' in hat ? hat.axis : across ? hat.x : hat.y}` });
      }
    }
    base.axes.forEach((axis, i) => {
      const source = base.axisSources[i];
      if (hatAxes.includes(source)) return;
      layout.axes.push(this.resting.has(source) ? { ...axis, center: axis.min } : axis);
      layout.axisSources.push(source);
    });
    return layout;
  }

  /** Lays a pad out as its shape now has it, its buttons and axes as its latest snapshot left
   * them, for the source to declare. */
  declare(pad: Pad): void {
    const layout = this.layout();
    const own = layout.buttonSources.length;
    const pressed = new Uint8Array(layout.buttons.length);
    pressed.set(pad.pressed.subarray(0, own));
    const bits = this.#bits(this.previous);
    for (let i = own; i < pressed.length; i++) pressed[i] = (bits >> (i - own)) & 1;
    pad.layout = layout;
    pad.pressed = pressed;
    pad.values = Float64Array.from(layout.axisSources, (source) => this.previous[source]);
    pad.info = { ...pad.info, buttons: layout.buttons, axes: layout.axes };
  }

  /** Reads the d-pad's buttons from a snapshot's axes, read at `poll`, as changes after `changes`,
   * which it returns. */
  read(
    pad: Pad,
    axes: readonly number[],
    poll: Micros,
    changes: ButtonChange[] | undefined
  ): ButtonChange[] | undefined {
    if (!this.hat) return changes;
    const bits = this.#bits(axes);
    const own = pad.layout.buttonSources.length;
    for (let d = 0, i = own; d < DPAD.length; d++, i++) {
      const pressed = (bits >> d) & 1 ? 1 : 0;
      if (pressed === pad.pressed[i]) continue;
      pad.pressed[i] = pressed;
      (changes ??= []).push([poll, i, pressed]);
    }
    return changes;
  }

  /** Takes a snapshot's axes, and says whether they changed the hat: one found, or two axes
   * found to be no hat. A value that is no number, as Safari can pass on, tells nothing. */
  see(axes: readonly number[]): boolean {
    const count = Math.min(axes.length, this.previous.length);
    if (this.#twoAxes) {
      for (let i = 0; i < count; i++) {
        const value = axes[i];
        if (!this.#cross[i] || !Number.isFinite(value)) continue;
        if (!onCross(value)) this.#cross[i] = 0;
        else if (value === 0 && this.#swing[i] === 1) this.#swing[i] = 2;
        else if (value !== 0 && this.previous[i] === 0 && this.#swing[i] === 0) this.#swing[i] = 1;
      }
    }
    const { hat } = this;
    if (hat) {
      if ('axis' in hat || (this.#cross[hat.x] && this.#cross[hat.y])) return false;
      this.#ruledOut.add(hat.x).add(hat.y);
      this.hat = undefined;
      return true;
    }
    for (let i = 0; i < count; i++) {
      if (Math.abs(axes[i]) > HAT_AT_REST) {
        this.hat = { axis: i };
        return true;
      }
    }
    if (!this.#twoAxes) return false;
    for (let i = 0; i + 1 < count; i++) {
      if (this.#swing[i] !== 2 || this.#swing[i + 1] !== 2) continue;
      if (!this.#cross[i] || !this.#cross[i + 1]) continue;
      if (this.#ruledOut.has(i) || this.#ruledOut.has(i + 1)) continue;
      this.hat = { x: i, y: i + 1 };
      return true;
    }
    return false;
  }

  /** Keeps a snapshot's axes as the latest, once it is read. */
  settle(axes: readonly number[]): void {
    for (let i = 0; i < this.previous.length; i++) {
      const value = axes[i];
      if (Number.isFinite(value)) this.previous[i] = value;
    }
  }

  /** The d-pad's directions the hat holds in a snapshot's axes, as bits. */
  #bits(axes: ArrayLike<number>): number {
    const { hat } = this;
    if (!hat) return 0;
    return 'axis' in hat
      ? hatDirections(axes[hat.axis] ?? 0)
      : crossDirections(axes[hat.x] ?? 0, axes[hat.y] ?? 0);
  }
}

/**
 * Gives a pad read with no standard layout its shape, from its axes: its first snapshot's, as it
 * connects, or where it was read before this module came, its latest, `settled`, which it is
 * declared anew with. Says whether its shape changed how it is laid out.
 */
export function adopt(pad: Pad, axes: readonly number[], settled: boolean): boolean {
  if (!pad.numbered) return false;
  const shape = new PadShape(pad.layout, axes, hatOnTwoAxes(navigator.userAgent ?? ''));
  pad.shape = shape;
  if (settled) shape.settle(axes);
  if (!shape.hat && shape.resting.size === 0) return false;
  shape.declare(pad);
  return true;
}
