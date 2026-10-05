// Vibrate, the pad tools' rumble (docs/plan.md, Pad tools and Vibration test): asked of whichever
// source reads the pad, which says beforehand whether it can, and offered only where it can, with
// the reason in the pad's Controller tab where it cannot. Through the Gamepad API the browser's
// actuator is asked; WebHID and the app write the pad's own output report, and a Bluetooth Sony
// pad in its reduced mode is switched to its full report by it, so the page warns first, as it
// does for a DualShock 4 that Chrome on Windows would switch the same way, if it is on Bluetooth.
//
// One press plays the vibration test: the left motor alone, then the right alone, then both, so a
// dead motor cannot hide behind the other. Every source sets the two motors apart, the strong on
// the left and the weak on the right on every pad padbench rumbles, so each step is one rumble
// with the other side at 0.

import type { DeviceId, DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import type { EngineSource } from '$lib/input/engine';
import type { GamepadSource } from '$lib/input/gamepad';
import type { WebHidSource } from '$lib/input/webhid';
import { decodersOf, webHidOffered } from './pad-source';
import type { Screen } from './screen/screen-state.svelte';

/** The vibration test's steps, in order: each motor alone, then both. */
export const MOTORS = ['left', 'right', 'both'] as const;
export type Motor = (typeof MOTORS)[number];

/** An Xbox pad's trigger motors, as the motor test plays them and the drawing shows them, by
 * side: one alone, or both. */
export type TriggerMotor = `${Motor}-trigger`;

/** Each step at 0.8 for half a second, with a quarter of a second between steps. */
const STRENGTH = 0.8;
const DURATION_MS = 500;
const PAUSE_MS = 250;

/** The vibration test playing: on which pad, the step it is at, and whether that step's motors
 * are on, rather than resting before the next; `turn` tells one test from the next. */
export interface Vibrating {
  device: DeviceId;
  turn: number;
  motor: Motor;
  on: boolean;
}

export interface Rumblers {
  gamepad: GamepadSource;
  webhid: WebHidSource;
  engine: EngineSource;
}

/** Whether the source that reads a pad can rumble it, and whether that first needs the Bluetooth
 * Sony warning: `after_switch`. */
export function rumbleSupport(
  info: DeviceInfo,
  rumblers: Rumblers
): 'write' | 'after_switch' | 'none' {
  if (info.source === 'gamepad') {
    if (!rumblers.gamepad.canVibrate(info.id)) return 'none';
    return rumblers.gamepad.mayHaveToSwitch(info.id) ? 'after_switch' : 'write';
  }
  return info.capabilities.rumble ?? 'none';
}

/** Whether WebHID could rumble a pad the Gamepad API reads and cannot, as Chrome cannot a
 * DualSense on Windows: one whose output report it knows, or whose link writes its rumble. */
export function webHidRumbles(
  info: DeviceInfo,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'>
): boolean {
  if (!webHidOffered(info, controllers, screen)) return false;
  return decodersOf(info, screen).some((model) => model.output !== undefined || !!model.link);
}

/** Why Vibrate is not offered for a pad, which its Controller tab says: the browser cannot rumble
 * it, though WebHID could; the browser cannot; or its source could, but padbench cannot
 * rumble this pad yet. Undefined where it can. */
export type NoRumble = 'webhid' | 'browser' | 'later';

export function noRumble(
  info: DeviceInfo,
  rumblers: Rumblers,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'>
): NoRumble | undefined {
  if (rumbleSupport(info, rumblers) !== 'none') return undefined;
  if (info.source !== 'gamepad') return 'later';
  return webHidRumbles(info, controllers, screen) ? 'webhid' : 'browser';
}

/** A step's two motors, from 0 to 1: the strong is the left motor, the weak the right. */
export function magnitudes(motor: Motor): [strong: number, weak: number] {
  return [motor === 'right' ? 0 : STRENGTH, motor === 'left' ? 0 : STRENGTH];
}

/** Rumbles a pad for one step, and resolves with whether its source did: through the Gamepad API
 * as the effect ends; through WebHID once the pad takes the write, and through the engine once it
 * has set the motors or handed the report to the pad's writer, each of which stops the motors
 * itself when the step's time is up. */
export function rumble(info: DeviceInfo, rumblers: Rumblers, motor: Motor): Promise<boolean> {
  const [strong, weak] = magnitudes(motor);
  switch (info.source) {
    case 'gamepad':
      return rumblers.gamepad.vibrate(info.id, strong, weak, DURATION_MS);
    case 'webhid':
      return rumblers.webhid.rumble(info.id, strong, weak, DURATION_MS);
    case 'engine':
      return rumblers.engine.rumble(info.id, strong, weak, DURATION_MS * 1000);
    default:
      return Promise.resolve(false);
  }
}

/** Tells one test from the next, so one that was replaced stops where it is. */
let turns = 0;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Plays the vibration test on a pad (docs/plan.md, Vibration test): each motor alone, then both,
 * with the step playing in `screen.vibrating`, which the words beside Vibrate and the drawing's
 * motors show. Each step's rumble asks again whether the pad can rumble, and one the pad did not
 * take is kept in `screen.vibrateFailed`, which says so. It ends after both, or as soon as a step
 * fails, the pad goes, another of its readings or another pad is chosen, or another test starts:
 * no step after that starts, and the one playing runs out its time, as its source stops it. A
 * second press on the pad while it plays does nothing.
 */
export async function vibrationTest(
  info: DeviceInfo,
  rumblers: Rumblers,
  screen: Pick<Screen, 'chosen' | 'vibrating' | 'vibrateFailed' | 'rumbles'>,
  controllers: Pick<Controllers, 'devices'>
): Promise<void> {
  if (screen.vibrating?.device === info.id) return;
  const turn = ++turns;
  const going = () =>
    screen.vibrating?.turn === turn &&
    screen.chosen === info.id &&
    controllers.devices.some((c) => c.info.id === info.id);
  try {
    for (const [i, motor] of MOTORS.entries()) {
      if (i > 0) {
        await pause(PAUSE_MS);
        if (!going()) return;
      }
      screen.vibrating = { device: info.id, turn, motor, on: true };
      const ok = await rumble(info, rumblers, motor).catch(() => false);
      // Another test took over, and says what it plays.
      if (screen.vibrating?.turn !== turn) return;
      screen.vibrateFailed = ok ? undefined : info.id;
      screen.rumbles++;
      if (!ok) return;
      // WebHID's and the engine's rumbles resolve as they get under way, and run their time from
      // then; the Gamepad API's effect resolves as it ends.
      if (info.source !== 'gamepad') await pause(DURATION_MS);
      if (!going()) return;
      screen.vibrating = { device: info.id, turn, motor, on: false };
    }
  } finally {
    if (screen.vibrating?.turn === turn) screen.vibrating = undefined;
  }
}
