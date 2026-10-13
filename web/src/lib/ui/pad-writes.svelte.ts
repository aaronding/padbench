// What the PlayStation, Nintendo and Xbox stages' panels set on a pad through its source
// (docs/plan.md, Light test, Trigger test and The stage): its light bar and player lights, a Switch
// Pro Controller's Home ring, its adaptive triggers' effects, and the motor test's motors, by their
// strength or a Switch Pro Controller's as tones, an Xbox pad's trigger motors among them, with
// what each pad was last set to, which the drawing and the panels show. Through WebHID in a
// browser and the engine in the app, each of which writes the pad's output report or
// its subcommands; the Gamepad API sets none of them but a motor's strength, through the browser's
// rumble, and an Xbox pad's trigger motors through its `trigger-rumble`; and a DualSense's tones
// over USB, in the app through the engine's audio and in Chrome through Web Audio once its output
// is found (haptic-audio.svelte.ts). With them, the switch of a Bluetooth Sony pad to its full
// report, which the pad's Controller tab offers through WebHID, and how it went; and how a Switch 2
// Pro Controller's setup through WebUSB stands, as WebHID's reader says.
//
// What was set is put back as the player leaves it, where padbench knows how it was: a panel puts
// back what it set as it closes, which it also does as another pad is chosen, and the page puts
// back every pad's as it is hidden or closed, as far as a closing page can still write. The WebHID
// reader puts back the rest as it lets a pad go. A setting that changes faster than the pad takes
// it, as a colour picker's or a slider's does, is written as the write before it ends, the latest
// only. Trigger effects go off. Player lights a pad reports, as a Switch Pro Controller's, go back
// to what it said they were before they were first set. Every other light stays as padbench left
// it, and is still shown so, since no pad says what it showed before: putting it out would leave
// the pad dark where it was lit. Coming back to the page or the pad sets nothing again until the
// player does.

import { createContext } from 'svelte';
import type { DeviceId, DeviceInfo, PlayerLightsState, WriteSupport } from '$lib/input/contract';
import { TRIGGER_OFF, type ToneSide } from '$lib/input/hid/formats';
import type { EngineSource } from '$lib/input/engine';
import type { GamepadSource } from '$lib/input/gamepad';
import type { HapticAudio } from '$lib/input/haptic-audio.svelte';
import { playsAudio } from '$lib/input/haptics';
import type { OutputState } from '$lib/input/hid/formats';
import type { Lights, SwitchResult } from '$lib/input/hid/reader';
import type { SetupState } from '$lib/input/hid/switch2-setup';
import type { WebHidSource } from '$lib/input/webhid';
import { triggerEffect, type TriggerEffect } from '$lib/model/trigger-effects';

export type Rgb = readonly [red: number, green: number, blue: number];
export type Side = 'left' | 'right';
/** What the panels set, as the source's capabilities name it: `rumble` the motors' strength, and
 * `triggerRumble` an Xbox pad's trigger motors'. */
export type Settable =
  'light' | 'players' | 'triggers' | 'home' | 'tones' | 'rumble' | 'triggerRumble';

/** Which of a side's motors the motor test plays: its grip's, as every pad padbench rumbles has, or
 * on an Xbox pad its trigger's. */
export type MotorPart = 'grip' | 'trigger';

/** What padbench last set on a pad: each where it set it. */
export interface PadSet {
  light?: Rgb;
  players?: number;
  flashing?: number;
  home?: number;
  left?: TriggerEffect;
  right?: TriggerEffect;
}

/** How long a tone or a motor is asked to play for, after which its source stops it unless asked
 * again, so it outlives no page that went away: the motor test asks again while it plays. */
export const TONE_HOLD_MS = 1000;

/** What sets a pad's lights, trigger effects and tones: WebHID, or the engine. */
interface Writer {
  setLights(device: DeviceId, lights: Lights): Promise<boolean>;
  setTriggers(device: DeviceId, effects: Pick<OutputState, 'left' | 'right'>): Promise<boolean>;
}

/** One write, through whichever source writes to the pad. */
type Write = (writer: Writer) => Promise<boolean>;

/** What a write sets, which `failed` names: a later one of the same kind waits for it. */
type Kind = 'lights' | 'triggers' | 'tones' | 'motors';

/** A write that waits for the Bluetooth Sony warning, which the dialog carries out when asked, or
 * the switch to the full report itself, `full`. */
export interface PendingWrite {
  device: DeviceId;
  what: Settable | 'full';
  run: () => void;
}

export class PadWrites {
  readonly #webhid: WebHidSource;
  readonly #engine: EngineSource | undefined;
  readonly #gamepad: GamepadSource | undefined;
  readonly #audio: HapticAudio | undefined;
  #set = $state<Record<DeviceId, PadSet>>({});
  /** The Home ring's brightness padbench last wrote to each pad, which the drawing and the light
   * panel show, since the pad cannot report it. */
  #home = $state<Record<DeviceId, number>>({});
  /** What each pad said its player lights showed as padbench first set them, which putting them
   * back restores: none for a pad that does not say, whose lights stay as padbench left them. No
   * state, since nothing shows it. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #before = new Map<DeviceId, PlayerLightsState | undefined>();
  /** The motor test's motor a pad plays, by its strength or as a tone, which its drawing shows in
   * its grips or its triggers. */
  playing = $state<{ device: DeviceId; side: ToneSide; part: MotorPart } | undefined>();
  /** Whether what plays is a tone, rather than a motor by its strength alone: no state, since
   * nothing shows it. */
  #playsTone = false;
  /** Rumbles the Gamepad API has answered, so whether the browser can rumble a pad, which it
   * keeps to itself, is asked again after each: a pad it refused loses the motor test. */
  #browserAnswers = $state(0);
  /** Whether the trigger test gives both triggers the same effect, by pad. */
  #same = $state<Record<DeviceId, boolean>>({});
  /** The write the Bluetooth Sony warning holds, until it is answered. */
  pending = $state<PendingWrite | undefined>();
  /** The pad whose player lights the light test is counting, which its drawing shows magnified
   * meanwhile. */
  counting = $state<DeviceId | undefined>();
  /** The latest write a pad did not take, and what it set, which that panel says: a refused
   * trigger effect is no word on the lights, nor the other way round. */
  failed = $state<{ device: DeviceId; kind: Kind } | undefined>();
  /** The pad a switch to its full report is under way on, and how each pad's latest went. */
  switching = $state<DeviceId | undefined>();
  #switched = $state<Record<DeviceId, SwitchResult>>({});
  /** The pads a game rumbles, which putting back stops: no state, since nothing shows it. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #rumbling = new Set<DeviceId>();
  /** Writes under way, by pad and what they set, and the latest asked for while they are: no
   * state, since nothing shows them. */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  readonly #busy = new Map<string, Write | undefined>();

  constructor(
    webhid: WebHidSource,
    engine?: EngineSource,
    gamepad?: GamepadSource,
    audio?: HapticAudio
  ) {
    this.#webhid = webhid;
    this.#engine = engine;
    this.#gamepad = gamepad;
    this.#audio = audio;
  }

  /** What plays a DualSense's tones in the browser, where the browser can play to its output. */
  get audio(): HapticAudio | undefined {
    return this.#audio?.available ? this.#audio : undefined;
  }

  /** Whether a pad's tones would play through the browser's audio: a DualSense WebHID reads over
   * USB, in a browser that can play to its output. */
  hearsAudio(info: Pick<DeviceInfo, 'source' | 'bus' | 'vendor' | 'product'>): boolean {
    return (
      info.source === 'webhid' && info.bus === 'usb' && playsAudio(info) && this.audio !== undefined
    );
  }

  /** The source that writes to a pad, by its id: WebHID's or the engine's. */
  #writer(device: DeviceId): Writer | undefined {
    if (device.startsWith('webhid:')) return this.#webhid;
    if (device.startsWith('engine:')) return this.#engine;
    return undefined;
  }

  /** What padbench last set on a pad. */
  of(device: DeviceId): PadSet {
    return this.#set[device] ?? {};
  }

  /** How bright padbench last left a pad's Home ring, from 0 to 15, putting it back included; none
   * before padbench has written it, when nothing here knows how it is lit. */
  home(device: DeviceId): number | undefined {
    return this.#home[device];
  }

  same(device: DeviceId): boolean {
    return this.#same[device] ?? false;
  }

  setSame(device: DeviceId, same: boolean): void {
    this.#same = { ...this.#same, [device]: same };
  }

  /** Whether a pad's source can set `what`, and whether that needs the Bluetooth Sony warning
   * first: `after_switch`. Through WebHID and the engine, as their capabilities say; a motor's
   * strength through the Gamepad API too, where the browser can rumble the pad, as Vibrate asks it
   * (vibrate.ts), and an Xbox pad's trigger motors where its actuator plays `trigger-rumble`; and
   * a DualSense's tones over USB through the browser's audio, once its output is found. For
   * `full`, the switch itself: `after_switch` while WebHID reads the pad in a reduced report, and
   * `none` otherwise, as the engine's switch comes later. */
  support(info: DeviceInfo, what: Settable | 'full'): WriteSupport {
    if (what === 'tones' && this.hearsAudio(info)) {
      return this.#audio!.plays(info.id) ? 'write' : 'none';
    }
    if (what === 'rumble' && info.source === 'gamepad') {
      void this.#browserAnswers;
      if (!this.#gamepad?.canVibrate(info.id)) return 'none';
      return this.#gamepad.mayHaveToSwitch(info.id) ? 'after_switch' : 'write';
    }
    if (what === 'triggerRumble' && info.source === 'gamepad') {
      void this.#browserAnswers;
      return this.#gamepad?.canRumbleTriggers(info.id) ? 'write' : 'none';
    }
    if (!this.#writer(info.id)) return 'none';
    if (what !== 'full') return info.capabilities[what] ?? 'none';
    if (info.source !== 'webhid') return 'none';
    const { touch, motion, battery } = info.capabilities;
    return [touch, motion, battery].includes('after_switch') ? 'after_switch' : 'none';
  }

  /** What the motor test plays a pad's motors by: tones, where its source plays them, as a Switch
   * Pro Controller's actuators, and otherwise their strength alone; and whether it can, and must
   * warn first. */
  motors(info: DeviceInfo): { tones: boolean; support: WriteSupport } {
    const tones = this.support(info, 'tones');
    if (tones !== 'none') return { tones: true, support: tones };
    return { tones: false, support: this.support(info, 'rumble') };
  }

  /** How a pad's latest switch to its full report went, where there was one. */
  switched(device: DeviceId): SwitchResult | undefined {
    return this.#switched[device];
  }

  /** How a pad's setup through WebUSB stands, where it needs one (see WebHidSource.setUp). */
  setup(device: DeviceId): SetupState | undefined {
    return this.#webhid.setups.of(device);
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

  /** Sets a pad's light bar, player lights or Home ring, each where given; what it was set to shows
   * at once, and `failed` says whether the pad took it. `reported` is what a pad that says what its
   * player lights show last said, which putting them back restores, as of the first set. */
  setLights(
    info: DeviceInfo,
    lights: Pick<PadSet, 'light' | 'players' | 'flashing' | 'home'>,
    reported?: PlayerLightsState
  ): void {
    if (lights.players !== undefined && !this.#before.has(info.id)) {
      this.#before.set(info.id, reported);
    }
    this.#record(info.id, lights);
    if (lights.home !== undefined) this.#home = { ...this.#home, [info.id]: lights.home };
    this.#send(info.id, 'lights', (writer) => writer.setLights(info.id, lights), true);
  }

  /**
   * Plays a tone on a pad's actuators, `side` at `hz` and `amplitude` thousandths of the most, the
   * other at rest, for TONE_HOLD_MS unless asked again; an amplitude of 0 stops it. `failed` says
   * whether the pad took it.
   */
  tone(info: DeviceInfo, side: ToneSide, hz: number, amplitude: number): void {
    const device = info.id;
    this.playing = amplitude > 0 ? { device, side, part: 'grip' } : undefined;
    this.#playsTone = true;
    this.#send(device, 'tones', () => this.#tone(device, side, hz, amplitude), true);
  }

  /**
   * Plays a pad's motor on `side`, or both, by its strength alone, from 0 to 1, the others at rest,
   * for TONE_HOLD_MS unless asked again; a strength of 0 stops it. The left grip's is the strong
   * motor and the right's the weak, on every pad padbench rumbles (vibrate.ts); `trigger`, an Xbox
   * pad's trigger's instead. Through the Gamepad API it plays at once, each rumble cutting short the
   * one before, which the browser counts as played; through WebHID and the engine, the latest asked
   * for, once the write before it ends. `failed` says whether the pad took it.
   */
  motor(info: DeviceInfo, side: ToneSide, strength: number, part: MotorPart = 'grip'): void {
    const device = info.id;
    this.playing = strength > 0 ? { device, side, part } : undefined;
    this.#playsTone = false;
    const left = side === 'right' ? 0 : strength;
    const right = side === 'left' ? 0 : strength;
    const [strong, weak] = part === 'grip' ? [left, right] : [0, 0];
    const triggers = part === 'trigger' ? { left, right } : undefined;
    if (info.source === 'gamepad') {
      const gamepad = this.#gamepad;
      if (!gamepad) return;
      void gamepad.vibrate(device, strong, weak, TONE_HOLD_MS, triggers).then((ok) => {
        if (!ok) this.failed = { device, kind: 'motors' };
        else if (this.failedOn(device, 'motors')) this.failed = undefined;
        this.#browserAnswers++;
      });
      return;
    }
    this.#send(device, 'motors', () => this.#rumble(device, strong, weak, triggers), true);
  }

  /** Stops what the motor test plays on a pad, a tone or a motor, if it plays one. */
  stop(device: DeviceId): void {
    if (this.playing?.device !== device) return;
    this.playing = undefined;
    if (this.#playsTone) this.#send(device, 'tones', () => this.#tone(device, 'both', 160, 0));
    else if (device.startsWith('gamepad:')) this.#gamepad?.stopVibrating(device);
    else this.#send(device, 'motors', () => this.#rumble(device, 0, 0));
  }

  #tone(device: DeviceId, side: ToneSide, hz: number, amplitude: number): Promise<boolean> {
    const audio = this.#audio;
    if (audio?.plays(device)) {
      // The pad's actuators play its audio only once handed back from a rumble, which writes
      // nothing where nothing gave them to it since.
      return this.#webhid
        .handBack(device)
        .then((ok) => audio.play(device, side, hz, amplitude, TONE_HOLD_MS) && ok);
    }
    if (device.startsWith('webhid:')) {
      return this.#webhid.tone(device, side, hz, amplitude, TONE_HOLD_MS);
    }
    const engine = device.startsWith('engine:') ? this.#engine : undefined;
    return engine?.tone(device, side, hz, amplitude, TONE_HOLD_MS * 1000) ?? Promise.resolve(false);
  }

  /** A rumble of TONE_HOLD_MS through WebHID or the engine, which each stop it when the time is up,
   * with an Xbox pad's trigger motors through the engine where given; 0 and 0 stop it at once, the
   * trigger motors too. */
  #rumble(
    device: DeviceId,
    strong: number,
    weak: number,
    triggers?: { left: number; right: number }
  ): Promise<boolean> {
    if (device.startsWith('webhid:')) {
      return this.#webhid.rumble(device, strong, weak, TONE_HOLD_MS);
    }
    const engine = device.startsWith('engine:') ? this.#engine : undefined;
    return (
      engine?.rumble(device, strong, weak, TONE_HOLD_MS * 1000, triggers) ?? Promise.resolve(false)
    );
  }

  /** Sets an effect on one trigger, or on both while the test gives both the same. */
  setEffect(info: DeviceInfo, side: Side, effect: TriggerEffect): void {
    const sides: Side[] = this.same(info.id) ? ['left', 'right'] : [side];
    this.setEffects(info, Object.fromEntries(sides.map((s) => [s, effect])));
  }

  /** Sets each trigger given its own effect, in one write, as a game sets them: the trigger
   * test's Same as L2 is the test's, not the game's. */
  setEffects(info: DeviceInfo, effects: Partial<Record<Side, TriggerEffect>>): void {
    const sides = (['left', 'right'] as const).filter((side) => effects[side]);
    const bytes = sides.map((side) => triggerEffect(effects[side]!));
    if (sides.length === 0 || bytes.some((b) => !b)) return;
    this.#record(info.id, Object.fromEntries(sides.map((side) => [side, effects[side]])));
    const written = Object.fromEntries(sides.map((side, k) => [side, bytes[k]!]));
    this.#send(info.id, 'triggers', (writer) => writer.setTriggers(info.id, written), true);
  }

  /**
   * Rumbles a pad as a game does, its strong, left motor and its weak, right one each at its own
   * strength, from 0 to 1, for TONE_HOLD_MS unless asked again, through whatever reads it, as
   * Vibrate's motors play; none at all stops it. Neither the drawing nor the motor test shows it,
   * and nothing says whether the pad took it.
   */
  rumble(info: DeviceInfo, strong: number, weak: number): void {
    const device = info.id;
    if (strong <= 0 && weak <= 0) {
      this.stopRumble(device);
      return;
    }
    this.#rumbling.add(device);
    if (info.source === 'gamepad') {
      void this.#gamepad?.vibrate(device, strong, weak, TONE_HOLD_MS);
      return;
    }
    this.#send(device, 'motors', () => this.#rumble(device, strong, weak));
  }

  /** Stops a game's rumble on a pad, if it rumbles one. */
  stopRumble(device: DeviceId): void {
    if (!this.#rumbling.delete(device)) return;
    if (device.startsWith('gamepad:')) this.#gamepad?.stopVibrating(device);
    else this.#send(device, 'motors', () => this.#rumble(device, 0, 0));
  }

  /** Puts a pad's player lights back as the pad said they were before padbench first set them,
   * where it says; every other light padbench set stays, and so does what padbench keeps of it. */
  putBackLights(device: DeviceId): void {
    const { players } = this.of(device);
    const before = this.#before.get(device);
    if (players === undefined || !before) return;
    this.#before.delete(device);
    this.#forget(device, ['players', 'flashing']);
    this.#send(device, 'lights', (writer) =>
      writer.setLights(device, {
        players: before.lit,
        ...(before.flashing && { flashing: before.flashing })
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
    this.#send(device, 'triggers', (writer) => writer.setTriggers(device, off));
  }

  /** Puts back what padbench can on every pad, as the page is hidden or closed, and stops the tone
   * or the motor playing. */
  putBackAll(): void {
    for (const device of Object.keys(this.#set)) {
      this.putBackLights(device);
      this.putBackTriggers(device);
    }
    for (const device of [...this.#rumbling]) this.stopRumble(device);
    if (this.playing) this.stop(this.playing.device);
  }

  /**
   * Keeps what padbench set on a pad as its new reading takes the place of the one it was set
   * through, which went silent a moment before (see Controllers.disconnected), as only a Sony
   * pad's can: what the panels set and show goes to the new reading, and the trigger effects are
   * set again, since the source set them off as the pad went, where the pad takes them with no
   * warning first, and are forgotten otherwise. The lights stay as the pad shows them, and a motor
   * the motor test plays goes on as the test asks for it again.
   */
  follow(from: DeviceId, to: DeviceInfo): void {
    const moved = <T>(record: Record<DeviceId, T>): Record<DeviceId, T> => {
      if (!(from in record)) return record;
      const { [from]: kept, ...rest } = record;
      return { ...rest, [to.id]: kept };
    };
    this.#set = moved(this.#set);
    this.#same = moved(this.#same);
    if (this.playing?.device === from) this.playing = { ...this.playing, device: to.id };
    if (this.counting === from) this.counting = to.id;
    // A write the old reading did not take went to a pad that had gone quiet.
    if (this.failed?.device === from) this.failed = undefined;
    const { left, right } = this.of(to.id);
    if (!left && !right) return;
    if (this.support(to, 'triggers') === 'write') this.setEffects(to, { left, right });
    else this.#forget(to.id, ['left', 'right']);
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

  /** Whether a pad's latest write of `kind` is one it did not take. */
  failedOn(device: DeviceId, kind: Kind): boolean {
    return this.failed?.device === device && this.failed.kind === kind;
  }

  /** Writes now, through the pad's source, or, while a write of the same kind is under way, once it
   * ends: the latest asked for, the ones between dropped. `failed` follows the pad's answer where
   * `said`. */
  #send(device: DeviceId, kind: Kind, write: Write, said = false): void {
    const key = `${device} ${kind}`;
    if (this.#busy.has(key)) {
      this.#busy.set(key, write);
      return;
    }
    this.#busy.set(key, undefined);
    const writer = this.#writer(device);
    void (writer ? write(writer) : Promise.resolve(false))
      .catch(() => false)
      .then((ok) => {
        if (said && !ok) this.failed = { device, kind };
        else if (said && this.failedOn(device, kind)) this.failed = undefined;
        const next = this.#busy.get(key);
        this.#busy.delete(key);
        if (next) this.#send(device, kind, next, said);
      });
  }
}

/** Screen.svelte makes it, and the stage's panels set through it. */
export const [getPadWrites, setPadWrites] = createContext<PadWrites>();
