// The check of every control on the screen (docs/plan.md, Sending a pad's details): started in
// its guide dialog, which walks the person through it, and shown under the pad's Controller tab
// once it is over, where its recording can be shared or saved; Back, in the guide, undoes its
// latest step. A pad whose source could only
// number its controls is mapped instead, and the map, once the check ends, names them in this
// browser, as a guided capture's does, beside what an earlier check of it named; a pad named by a
// guess is mapped as one nothing names, its guess set aside while the check runs. The check lives
// on the pad's controller and the recording in the recorder, outside Svelte's state, so whatever
// starts, skips, stops or ends it moves the controller's version, which both follow.

import { hasNumbered, wholeSticks, type ControlMap } from '$lib/input/control-map';
import { normalizeAxis, type ButtonInfo, type DeviceInfo } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import type { Recorder, RecordingFile } from '$lib/input/recorder.svelte';
import type { Declared } from '$lib/input/seen';
import { checkReportOf, type CheckReport } from '$lib/input/seen-checks';
import { axisGroups, type StickSide } from '$lib/model/axes';
import { CONTROL_ORDER, deviceLabel, type Labelling } from '$lib/model/labels';
import { PadCheck, type CheckStep } from '$lib/model/pad-check';
import { m } from '$lib/paraglide/messages.js';
import { guesses } from './guesses.svelte';
import type { PadNames } from './pad-names.svelte';
import { shownControls as drawnOn } from './pad/layouts';
import { FIGHT_PADS, PADS } from './pad/pads';
import type { Drawn } from './screen/screen-state.svelte';
import { drawnControls } from './drawn';

/** Each finished check's recording, until another check of the pad replaces it. */
const files = new WeakMap<PadCheck, RecordingFile>();
/** The checks whose end was seen to, so a later recording of the pad is never taken for one. */
const settled = new WeakSet<PadCheck>();
/** The mappings whose map now names their pad's controls in this browser. */
const taught = new WeakSet<PadCheck>();
/** Automatic upload status of each finished check on padbench.com. */
export type CheckUpload = 'sending' | 'sent' | 'failed';
const uploads = new WeakMap<PadCheck, CheckUpload>();

/** A check as it stands: a new object each time it is read, so what shows it follows. */
export interface CheckView {
  check: PadCheck;
  /** Whether it maps a pad whose controls are only numbered. */
  mapping: boolean;
  over: boolean;
  done: number;
  total: number;
  skipped: CheckStep[];
  /** The steps a mapping passed over, the pad having nothing left to answer them. */
  absent: CheckStep[];
  /** Whether Back has a step to undo. */
  canGoBack: boolean;
  /** The step asked for, while the check goes on. */
  asked: CheckStep | undefined;
  /** How many directions the stick asked for has reached. */
  reached: number;
  /** Its recording, once it is over and was taken from the recorder. */
  file: RecordingFile | undefined;
  /** Whether its map names the pad's controls in this browser now. */
  named: boolean;
  /** Status of uploading the check result to padbench.com; undefined when not uploaded. */
  upload: CheckUpload | undefined;
}

export function viewOf(check: PadCheck | undefined): CheckView | undefined {
  if (!check) return undefined;
  const at = check.current;
  const asked = at === undefined || check.over ? undefined : check.steps[at];
  return {
    check,
    mapping: check.mapping,
    over: check.over,
    done: check.done,
    total: check.steps.length,
    skipped: check.skipped,
    absent: check.absent,
    canGoBack: check.canGoBack,
    asked,
    reached: asked?.kind === 'stick' ? check.reached(asked.side) : 0,
    file: files.get(check),
    named: taught.has(check),
    upload: uploads.get(check)
  };
}

/** A step's control or stick by the label the drawing gives it, as the guide and the Controller
 * tab name what was skipped. */
export function stepName(step: CheckStep, drawn: Labelling): string {
  switch (step.kind) {
    case 'control':
      return deviceLabel(step.control.control, drawn);
    case 'find':
      return deviceLabel({ id: step.control, raw: step.control } as ButtonInfo, drawn);
    default:
      return (step.side === 'left' ? m.stick_left : m.stick_right)();
  }
}

/** The control a step asks for, by its id, or its stick, as `stick:left`: what the drawing
 * rings. */
export function ringOf(step: CheckStep): string {
  switch (step.kind) {
    case 'control':
      return step.control.control.id;
    case 'find':
      return step.control;
    default:
      return `stick:${step.side}`;
  }
}

/** A step as the page's tests find it: its control's id, `roll_left` for a stick to roll round,
 * or `push_left_down` for a stick to push one way. */
export function stepKey(step: CheckStep): string {
  switch (step.kind) {
    case 'control':
      return step.control.control.id;
    case 'find':
      return step.control;
    case 'stick':
      return `roll_${step.side}`;
    case 'push':
      return `push_${step.side}_${step.way}`;
  }
}

/** The sticks a drawing shows: both on a pad, the left alone on a fight pad that has no right,
 * and none on an arcade stick or a leverless board. */
function drawnSticks({ layout, labels, skin }: Drawn): StickSide[] {
  if (skin) return ['left', 'right'];
  if (layout === 'pad') return PADS[labels].rightStick ? ['left', 'right'] : ['left'];
  if (layout === 'fight-pad') return FIGHT_PADS[labels].rightStick ? ['left', 'right'] : ['left'];
  return [];
}

/**
 * The check a pad takes, as it is drawn: its named controls the drawing shows, then its named
 * sticks; or, where its source could only number some of its controls, a mapping of the sticks
 * and the controls the drawing shows that it does not name, in the screen's order, a board's
 * touchpad's button among them where its record gives it one (`touchpad`). `info` is the pad as
 * it will be checked, where that is not as it is now: as its source declared it, for a pad whose
 * guess the check will set aside.
 */
export function planCheck(
  controller: Controller,
  drawn: Drawn,
  touchpad = false,
  info: DeviceInfo = controller.info
): PadCheck {
  if (!hasNumbered(info)) {
    const controls = drawnControls(info, drawn.layout, drawn.labels, drawn.skin);
    const sticks = axisGroups(info.axes).sticks.map((stick) => stick.side);
    return new PadCheck(controls, sticks);
  }
  const named = new Set<string>([...info.buttons, ...info.axes].map((control) => control.id));
  const order = (id: string) => (CONTROL_ORDER as readonly string[]).indexOf(id);
  const extras = touchpad ? (['touchpad'] as const) : [];
  const controls = drawnOn(drawn.layout, drawn.labels, extras, drawn.skin)
    .filter((id) => !named.has(id))
    .sort((a, b) => order(a) - order(b));
  const sticks = drawnSticks(drawn).filter((side) => !named.has(`${side}x`));
  const check = new PadCheck(controls, sticks, {
    buttons: info.buttons.map((button) => button.id),
    axes: info.axes.map((axis) => axis.id),
    resting: info.axes.map((axis) => axis.center === axis.min)
  });
  // Where the axes rest now, which each answer is measured from.
  if (info === controller.info && controller.axes.length === info.axes.length) {
    check.axes(controller.axes.map((value, i) => normalizeAxis(info.axes[i], value)));
  }
  return check;
}

/** Starts checking a pad, as it is drawn, and recording it, unless the check has nothing to ask
 * for. Says whether it started. */
export function startCheck(
  controller: Controller,
  recorder: Recorder,
  drawn: Drawn,
  touchpad = false
): boolean {
  const check = planCheck(controller, drawn, touchpad);
  if (check.steps.length === 0) return false;
  controller.check = check;
  recorder.start(controller.info.id);
  controller.version++;
  return true;
}

/** Passes the step asked for. */
export function skipStep(controller: Controller): void {
  controller.check?.skip();
  controller.version++;
}

/** Undoes the latest step done or skipped, which is asked for again. */
export function backStep(controller: Controller): void {
  controller.check?.back();
  controller.version++;
}

/** Ends the check where it is. */
export function stopCheck(controller: Controller): void {
  controller.check?.stop();
  controller.version++;
}

/** Whether the pad's check is being recorded now. */
export function recordingCheck(controller: Controller, recorder: Recorder): boolean {
  const recording = recorder.recording;
  return recording?.device === controller.info.id && recording.stopped === undefined;
}

/** `earlier` with `later` added: `later`'s entries first, so that where both name a numbered
 * control, `later`'s takes it (control-map.ts, nameControls), then `earlier`'s for the controls
 * `later` does not name. */
function addedTo(earlier: ControlMap, later: ControlMap): ControlMap {
  const kept = Object.entries(earlier.map).filter(([control]) => !(control in later.map));
  return { ...earlier, map: Object.fromEntries([...Object.entries(later.map), ...kept]) };
}

/** Options for uploading a finished check result on padbench.com. */
export interface SettleOptions {
  /** Declared buttons and axes before any map named them. */
  declared?: Declared;
  /** Builds the plain-text details (Copy details) once the check has settled. */
  describe?: () => string;
  /** Sends the check result to padbench.com; omitted off padbench.com. */
  send?: (report: CheckReport) => Promise<boolean>;
}

/**
 * Sees to the end of a pad's check that is over, or whose recording stopped or went: its recording
 * is stopped and taken from the recorder, the pad's details and how the check went in its header,
 * to share or save, unless it went with its pad, which the stage's notice keeps, or was saved from
 * that notice already. A mapping's map, if it names anything but one axis of a stick, names the
 * pad's controls in this browser, with what an earlier check or capture named, which it mapped
 * around, and goes into the recording's header beside its lines, which keep the controls as the
 * source numbered them. On padbench.com, the check summary, details text and any map are sent
 * automatically through `options.send`. A guess set aside for the check comes back, for whatever
 * the map leaves to it: nothing, where the map names anything. Does nothing while the check goes
 * on, or once its end was seen to.
 */
export function settleCheck(
  controller: Controller,
  recorder: Recorder,
  names: PadNames,
  options: SettleOptions = {}
): void {
  const check = controller.check;
  if (!check || settled.has(check)) return;
  const mine = recorder.recording?.device === controller.info.id;
  const recording = recordingCheck(controller, recorder);
  if (recording && !check.over) return;
  settled.add(check);
  check.stop();
  const keep = mine && recorder.recording?.ended !== 'gone';
  if (keep && recording) recorder.stop();
  // Taught before the recording is taken, so the recording is saved with the map too, as one
  // made later of the same pad would be.
  // A stick it mapped one axis of, as a check stopped after the stick's first step does, is no
  // stick, and is left out (control-map.ts, `wholeSticks`).
  const map = check.mapping ? wholeSticks(check.map()) : undefined;
  let kept: ControlMap | undefined;
  if (map) {
    const before = names.taught(controller.info);
    names.teach(controller.info, before ? addedTo(before, map) : map);
    taught.add(check);
    kept = names.taught(controller.info);
  }
  guesses.setAside(controller.info, false);
  const file = keep ? recorder.take() : undefined;
  if (file) files.set(check, file);
  if (options.send) {
    const report = checkReportOf(controller.info, check, {
      declared: options.declared,
      map: kept,
      details: options.describe?.() ?? null,
      stepKey
    });
    if (report) {
      uploads.set(check, 'sending');
      void options.send(report).then((ok) => {
        uploads.set(check, ok ? 'sent' : 'failed');
        controller.version++;
      });
    }
  }
  controller.version++;
}
