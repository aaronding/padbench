// The map from a pad's controls to a 3D game's actions (docs/plan.md, The first-person shooter
// test): each action is bound to the first of its controls the pad has, a button or a trigger, and
// read once a step from what the controllers store keeps of every pad: whether each is held, and
// its presses, so a press let go within one frame still counts. The sticks and the triggers'
// pulls are read the same way. Nothing here runs per row, and reading allocates nothing.

import { normalizeAxis, type DeviceInfo } from '$lib/input/contract';

/** What the controllers store keeps of a pad (input/controllers.svelte.ts), which a game reads. */
export interface PadState {
  readonly info: DeviceInfo;
  /** Whether each button is held, by its index in `info.buttons`. */
  readonly pressed: readonly boolean[];
  /** Whether each trigger counts as pressed, by its index in `info.axes`. */
  readonly triggers: readonly boolean[];
  /** Every axis's latest raw value. */
  readonly axes: readonly number[];
  /** Each control's presses so far, by its id, triggers' among them. */
  readonly stats: { readonly presses: ReadonlyMap<string, number> };
}

/** A game's actions, each with the controls it is bound to by id, the first the pad has winning:
 * a button, or a trigger as padbench counts it pressed. */
export type Bindings<A extends string> = Readonly<Record<A, readonly string[]>>;

interface Bound {
  /** The control the pad has, and where: a button's index, or a trigger's axis, or -1. */
  control: string | undefined;
  button: number;
  axis: number;
  /** Its presses when last read. */
  presses: number;
  held: boolean;
  pressed: boolean;
}

/** A stick's push, normalised, up negative. */
export interface Push {
  x: number;
  y: number;
}

export class PadActions<A extends string> {
  readonly #bindings: Bindings<A>;
  readonly #bound: Record<string, Bound> = {};
  readonly #all: Bound[] = [];
  /** The description the actions were bound for. */
  #info: DeviceInfo | undefined;
  /** Each stick's axes, by index, or -1. */
  readonly #sticks = { left: [-1, -1], right: [-1, -1] };

  constructor(bindings: Bindings<A>) {
    this.#bindings = bindings;
    for (const action of Object.keys(bindings)) {
      const bound: Bound = {
        control: undefined,
        button: -1,
        axis: -1,
        presses: 0,
        held: false,
        pressed: false
      };
      this.#bound[action] = bound;
      this.#all.push(bound);
    }
  }

  /** Reads the pad: whether each action is held now, and whether it was pressed since the last
   * read. Presses made before the first read after `forget` do not count; one made just before the
   * pad was described anew, as it is when its frame rate changes, still does. */
  read(pad: PadState): void {
    if (pad.info !== this.#info) this.#bind(pad);
    for (const bound of this.#all) {
      bound.held =
        bound.button >= 0
          ? pad.pressed[bound.button] === true
          : bound.axis >= 0 && pad.triggers[bound.axis] === true;
      const presses = bound.control === undefined ? 0 : (pad.stats.presses.get(bound.control) ?? 0);
      // Counts set back to nothing, as Reset counts does, are no press.
      bound.pressed = presses > bound.presses;
      bound.presses = presses;
    }
  }

  /** Forgets what was read, so presses from before the next read do not count. */
  forget(): void {
    this.#info = undefined;
  }

  held(action: A): boolean {
    return this.#bound[action].held;
  }

  pressed(action: A): boolean {
    return this.#bound[action].pressed;
  }

  /** The control an action is bound to on the pad last read, by id, or undefined where it has
   * none of the action's controls. */
  control(action: A): string | undefined {
    return this.#bound[action].control;
  }

  /** A stick's push, normalised, up negative, into `out`: none where the pad has no such stick. */
  stick(pad: PadState, side: 'left' | 'right', out: Push): void {
    if (pad.info !== this.#info) this.#bind(pad);
    const [x, y] = this.#sticks[side];
    const { axes } = pad.info;
    out.x = x >= 0 ? normalizeAxis(axes[x], pad.axes[x]) : 0;
    out.y = y >= 0 ? normalizeAxis(axes[y], pad.axes[y]) : 0;
  }

  /** How far an action bound to a trigger is pulled, from 0 to 1, or for a button, 1 while held. */
  pull(pad: PadState, action: A): number {
    if (pad.info !== this.#info) this.#bind(pad);
    const bound = this.#bound[action];
    if (bound.axis >= 0) {
      const value = normalizeAxis(pad.info.axes[bound.axis], pad.axes[bound.axis]);
      return Math.min(1, Math.max(0, value));
    }
    return bound.button >= 0 && pad.pressed[bound.button] ? 1 : 0;
  }

  #bind(pad: PadState): void {
    const { info } = pad;
    // The same pad described anew goes on counting each action's presses where its control stays.
    const same = this.#info?.id === info.id;
    this.#info = info;
    for (const [action, controls] of Object.entries(this.#bindings) as [A, readonly string[]][]) {
      const bound = this.#bound[action];
      const was = bound.control;
      bound.control = undefined;
      bound.button = bound.axis = -1;
      for (const control of controls) {
        const button = info.buttons.findIndex((b) => b.id === control);
        const axis = info.axes.findIndex((a) => a.id === control);
        if (button < 0 && axis < 0) continue;
        bound.control = control;
        bound.button = button;
        bound.axis = button < 0 ? axis : -1;
        break;
      }
      if (!same || bound.control !== was) {
        bound.presses =
          bound.control === undefined ? 0 : (pad.stats.presses.get(bound.control) ?? 0);
      }
      bound.held = bound.pressed = false;
    }
    for (const side of ['left', 'right'] as const) {
      this.#sticks[side][0] = info.axes.findIndex((a) => a.id === `${side}x`);
      this.#sticks[side][1] = info.axes.findIndex((a) => a.id === `${side}y`);
    }
  }
}

/** The pad's turn between two reads of how it is turned, for aiming or steering with it: about
 * gravity, to the left, and its nose rising, in radians. */
export class PadTurn {
  #yaw: number | undefined;
  #pitch = 0;

  /** Takes the pad's yaw and pitch now, in degrees, as model/orientation.ts gives them, and gives
   * the turn since the last read into `out`: none at the first, or after `forget`. */
  read(angles: { yaw: number; pitch: number }, out: { yaw: number; pitch: number }): void {
    if (this.#yaw === undefined) {
      out.yaw = out.pitch = 0;
    } else {
      // The shorter way round, across ±180°.
      const yaw = angles.yaw - this.#yaw;
      out.yaw = (((((yaw + 180) % 360) + 360) % 360) - 180) * RADIANS;
      out.pitch = (angles.pitch - this.#pitch) * RADIANS;
    }
    this.#yaw = angles.yaw;
    this.#pitch = angles.pitch;
  }

  forget(): void {
    this.#yaw = undefined;
  }
}

const RADIANS = Math.PI / 180;
