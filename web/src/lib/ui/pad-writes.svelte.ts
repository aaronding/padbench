// What the PlayStation stage's panels set on a pad through its source (docs/plan.md, Light test
// and Trigger test): its light bar and player lights, and its adaptive triggers' effects, with
// what each pad was last set to, which the drawing and the panels show, and how the player
// answered the light test, which the test details carry. Through WebHID for now; the app's engine
// sets none yet, and the Gamepad API cannot. With them, the switch of a Bluetooth Sony pad to its
// full report, which the pad's Controller tab offers, and how it went.
//
// Everything set is put back as the player leaves it: a panel puts back what it set as it closes,
// which it also does as another pad is chosen, and the page puts back every pad's as it is hidden
// or closed, as far as a closing page can still write. The WebHID reader puts back the rest as it
// lets a pad go. A setting that changes faster than the pad takes it, as a colour picker's or a
// slider's does, is written as the write before it ends, the latest only.

import { createContext } from 'svelte';
import type { DeviceId, DeviceInfo, WriteSupport } from '$lib/input/contract';
import { TRIGGER_OFF } from '$lib/input/hid/formats';
import type { SwitchResult } from '$lib/input/hid/reader';
import type { WebHidSource } from '$lib/input/webhid';
import { triggerEffect, type TriggerEffect } from '$lib/model/trigger-effects';

export type Rgb = readonly [red: number, green: number, blue: number];
export type Side = 'left' | 'right';
/** What the panels set, as the source's capabilities name it. */
export type Settable = 'light' | 'players' | 'triggers';

/** What padbench last set on a pad: each where it set it. */
export interface PadSet {
  light?: Rgb;
  players?: number;
  left?: TriggerEffect;
  right?: TriggerEffect;
}

/** How the player answered each light's test: whether they saw it. */
export interface LightAnswers {
  light?: boolean;
  players?: boolean;
}

/** A write that waits for the Bluetooth Sony warning, which the dialog carries out when asked, or
 * the switch to the full report itself, `full`. */
export interface PendingWrite {
  device: DeviceId;
  what: Settable | 'full';
  run: () => void;
}

export class PadWrites {
  readonly #webhid: WebHidSource;
  #set = $state<Record<DeviceId, PadSet>>({});
  #answers = $state<Record<DeviceId, LightAnswers>>({});
  /** Whether the trigger test gives both triggers the same effect, by pad. */
  #same = $state<Record<DeviceId, boolean>>({});
  /** The write the Bluetooth Sony warning holds, until it is answered. */
  pending = $state<PendingWrite | undefined>();
  /** The pad whose latest write it did not take, which its panel says. */
  failed = $state<DeviceId | undefined>();
  /** The pad a switch to its full report is under way on, and how each pad's latest went. */
  switching = $state<DeviceId | undefined>();
  #switched = $state<Record<DeviceId, SwitchResult>>({});
  /** Writes under way, by pad and what they set, and the latest asked for while they are: no
   * state, since nothing shows them. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #busy = new Map<string, (() => Promise<boolean>) | undefined>();

  constructor(webhid: WebHidSource) {
    this.#webhid = webhid;
  }

  /** What padbench last set on a pad. */
  of(device: DeviceId): PadSet {
    return this.#set[device] ?? {};
  }

  answers(device: DeviceId): LightAnswers {
    return this.#answers[device] ?? {};
  }

  answer(device: DeviceId, light: keyof LightAnswers, saw: boolean): void {
    this.#answers = { ...this.#answers, [device]: { ...this.answers(device), [light]: saw } };
  }

  same(device: DeviceId): boolean {
    return this.#same[device] ?? false;
  }

  setSame(device: DeviceId, same: boolean): void {
    this.#same = { ...this.#same, [device]: same };
  }

  /** Whether a pad's source can set `what`, and whether that needs the Bluetooth Sony warning
   * first: `after_switch`. Through WebHID alone, for now. For `full`, the switch itself:
   * `after_switch` while WebHID reads the pad in a reduced report, and `none` otherwise. */
  support(info: DeviceInfo, what: Settable | 'full'): WriteSupport {
    if (info.source !== 'webhid') return 'none';
    if (what !== 'full') return info.capabilities[what] ?? 'none';
    const { touch, motion, battery } = info.capabilities;
    return [touch, motion, battery].includes('after_switch') ? 'after_switch' : 'none';
  }

  /** How a pad's latest switch to its full report went, where there was one. */
  switched(device: DeviceId): SwitchResult | undefined {
    return this.#switched[device];
  }

  /** Holds the switch of a pad to its full report for the Bluetooth Sony warning, which the
   * caller opens and which carries it out. */
  askSwitch(info: DeviceInfo): void {
    this.pending = { device: info.id, what: 'full', run: () => void this.#switch(info.id) };
  }

  async #switch(device: DeviceId): Promise<void> {
    this.switching = device;
    const result = await this.#webhid.enhance(device).catch(() => ({ full: false }));
    if (this.switching === device) this.switching = undefined;
    this.#switched = { ...this.#switched, [device]: result };
  }

  /** Sets a pad's light bar or player lights, each where given; what it was set to shows at once,
   * and `failed` says whether the pad took it. */
  setLights(info: DeviceInfo, lights: Pick<PadSet, 'light' | 'players'>): void {
    this.#record(info.id, lights);
    this.#send(`${info.id} lights`, () => this.#webhid.setLights(info.id, lights), info.id);
  }

  /** Sets an effect on one trigger, or on both while the test gives both the same. */
  setEffect(info: DeviceInfo, side: Side, effect: TriggerEffect): void {
    const bytes = triggerEffect(effect);
    if (!bytes) return;
    const sides: Side[] = this.same(info.id) ? ['left', 'right'] : [side];
    this.#record(info.id, Object.fromEntries(sides.map((s) => [s, effect])));
    const effects = Object.fromEntries(sides.map((s) => [s, bytes]));
    this.#send(`${info.id} triggers`, () => this.#webhid.setTriggers(info.id, effects), info.id);
  }

  /** Puts out the light bar and the player lights padbench set on a pad. */
  putBackLights(device: DeviceId): void {
    const { light, players } = this.of(device);
    if (!light && players === undefined) return;
    this.#forget(device, ['light', 'players']);
    this.#send(`${device} lights`, () =>
      this.#webhid.setLights(device, {
        ...(light && { light: [0, 0, 0] as const }),
        ...(players !== undefined && { players: 0 })
      })
    );
  }

  /** Sets off the trigger effects padbench set on a pad. */
  putBackTriggers(device: DeviceId): void {
    const set = this.of(device);
    const sides = (['left', 'right'] as const).filter((side) => set[side]);
    if (sides.length === 0) return;
    this.#forget(device, sides);
    const off = Object.fromEntries(sides.map((side) => [side, TRIGGER_OFF]));
    this.#send(`${device} triggers`, () => this.#webhid.setTriggers(device, off));
  }

  /** Puts back everything padbench set on every pad, as the page is hidden or closed. */
  putBackAll(): void {
    for (const device of Object.keys(this.#set)) {
      this.putBackLights(device);
      this.putBackTriggers(device);
    }
  }

  /** Carries out a write, or, where it switches a Bluetooth Sony pad, holds it for the warning,
   * which the caller opens. Returns whether it waits for the warning. */
  ask(info: DeviceInfo, what: Settable, write: () => void): boolean {
    if (this.support(info, what) !== 'after_switch') {
      write();
      return false;
    }
    this.pending = { device: info.id, what, run: write };
    return true;
  }

  #record(device: DeviceId, set: PadSet): void {
    this.#set = { ...this.#set, [device]: { ...this.of(device), ...set } };
  }

  #forget(device: DeviceId, keys: (keyof PadSet)[]): void {
    const set = { ...this.of(device) };
    for (const key of keys) delete set[key];
    this.#set = { ...this.#set, [device]: set };
  }

  /** Writes now, or, while a write of the same kind is under way, once it ends: the latest asked
   * for, the ones between dropped. `failed` follows the pad's answer where `device` is given. */
  #send(key: string, write: () => Promise<boolean>, device?: DeviceId): void {
    if (this.#busy.has(key)) {
      this.#busy.set(key, write);
      return;
    }
    this.#busy.set(key, undefined);
    void write()
      .catch(() => false)
      .then((ok) => {
        if (device !== undefined) this.failed = ok ? undefined : device;
        const next = this.#busy.get(key);
        this.#busy.delete(key);
        if (next) this.#send(key, next, device);
      });
  }
}

/** Screen.svelte makes it, and the stage's panels set through it. */
export const [getPadWrites, setPadWrites] = createContext<PadWrites>();
