// The test details, as plain text someone can paste into an email or a report (docs/plan.md,
// Feedback): the versions, the browser or the app, the source, and the recording a pad plays from,
// where it does, the controller's reported id, mapping and key, whether its controls' names are a
// guess, the model it was recognised as and what it presents as, what was measured, and whose
// range the sticks are measured against, where their axes say, the controls not seen yet and how
// the check of every control went, with the map it made of a pad whose controls are only numbered,
// how a switch to the pad's full report went, and how a Switch 2 Pro Controller's setup through
// WebUSB stands; and, for the Controller tab's Copy details, what the source can measure.
// Built only when shown, and sent only with feedback, as its sender presses Send.

import { version } from '../../../../package.json';
import type { AxisInfo, ButtonInfo, DeviceInfo, SourceKind } from '$lib/input/contract';
import { numberingOf } from '$lib/input/gamepad';
import type { Controller } from '$lib/input/controllers.svelte';
import { stickCalibration, type StickCalibration } from '$lib/model/axes';
import type { LabelSet } from '$lib/model/controls';
import { deviceLabel } from '$lib/model/labels';
import { countsChatter } from '$lib/model/stats';
import type { Family, Recognition } from '$lib/model/models';
import type { CheckStep } from '$lib/model/pad-check';
import { m } from '$lib/paraglide/messages.js';
import { drawnControls } from '../drawn';
import { sharedMap } from '../pad-names.svelte';
import type { Layout } from '../pad/layouts';
import type { Skin } from '../pad/skins';
import type { SwitchResult } from '$lib/input/hid/reader';
import type { SetupOutcome, SetupState } from '$lib/input/hid/switch2-setup';

export { version };

const sourceName: Record<SourceKind, () => string> = {
  gamepad: m.source_name_gamepad,
  webhid: m.source_name_webhid,
  keyboard: m.source_name_keyboard,
  engine: m.source_name_engine
};

const calibrationText: Record<StickCalibration, () => string> = {
  read: m.details_text_calibration_read,
  unread: m.details_text_calibration_unread,
  partly: m.details_text_calibration_partly
};

export function testDetails(
  controller: Controller | undefined,
  drawn: { layout: Layout; labels: LabelSet; printed?: Family; skin?: Skin } | undefined,
  {
    app,
    agent,
    name,
    known,
    switched,
    setup
  }: {
    app: boolean;
    agent: string;
    name: string;
    known?: Recognition;
    /** How the pad's latest switch to its full report went, where there was one. */
    switched?: SwitchResult;
    /** How the pad's setup through WebUSB stands, where it needs one. */
    setup?: SetupState;
  }
): string {
  const lines = [
    app ? m.details_text_in_app({ version }) : m.details_text_version({ version }),
    m.details_text_browser({ agent })
  ];
  if (!controller || !drawn) return [...lines, m.details_text_none()].join('\n');
  const { info, rate, stats } = controller;
  lines.push(m.details_text_source({ source: sourceName[info.source]() }));
  if (info.recording !== undefined) {
    lines.push(m.details_text_recording({ file: info.recording }));
  }
  lines.push(m.details_text_controller({ name }));
  if (info.reported) {
    lines.push(
      m.details_text_reported({ id: info.reported.id, mapping: info.reported.mapping || '—' })
    );
  }
  lines.push(m.details_text_key({ key: info.key }));
  if (info.named === 'guess') lines.push(m.details_text_guessed());
  // Its record's map, for the numbering it is read in, where that is one players' checks sent.
  const numbering = info.source === 'webhid' ? 'hid' : numberingOf(info, agent);
  const recorded =
    numbering &&
    (known?.identity?.controls?.[numbering] ??
      (known && info.hid ? sharedMap(known, info.hid.collections) : undefined));
  if (info.named === 'record' && recorded?.unverified) {
    lines.push(m.details_text_unverified());
  }
  if (known?.model) lines.push(m.details_text_model({ model: known.model.id }));
  if (known?.presentsAs) lines.push(m.details_text_presents_as({ name: known.presentsAs }));
  const measured =
    info.capabilities.reportRate === 'none'
      ? m.details_text_rate_none()
      : rate
        ? `${Math.round(rate.hz)} Hz (${rate.kind})`
        : m.details_text_rate_counting();
  lines.push(m.details_text_rate({ rate: measured }));
  // Whether the sticks' figures are the pad's or estimates (docs/plan.md, The cards).
  const calibration = stickCalibration(info.axes);
  if (calibration) {
    lines.push(m.details_text_calibration({ calibration: calibrationText[calibration]() }));
  }
  const all = drawnControls(info, drawn.layout, drawn.labels, drawn.skin);
  const unseen = all.filter(({ control }) => !stats.presses.has(control.id));
  lines.push(
    m.details_text_seen({
      seen: String(all.length - unseen.length),
      total: String(all.length),
      bounces: countsChatter(info.capabilities.buttonChanges)
        ? String(stats.bounceCount)
        : m.details_text_chatter_unmeasurable()
    })
  );
  // Each control by its label and its id, which is the same whatever the label set.
  const named = (control: ButtonInfo | AxisInfo) =>
    `${deviceLabel(control, drawn)} (${control.id})`;
  // Every control is unseen before the first press, which the line above says already.
  if (unseen.length > 0 && unseen.length < all.length) {
    lines.push(m.details_text_unseen({ controls: unseen.map((c) => named(c.control)).join(', ') }));
  }
  const check = controller.check;
  if (check) {
    lines.push(
      m.details_text_check({
        done: String(check.done),
        total: String(check.steps.length)
      })
    );
    const stepName = (step: CheckStep) => {
      if (step.kind === 'control') return named(step.control.control);
      if (step.kind === 'find') return named({ id: step.control, raw: step.control } as ButtonInfo);
      return (step.side === 'left' ? m.stick_left : m.stick_right)();
    };
    if (check.skipped.length > 0) {
      lines.push(
        m.details_text_check_skipped({ controls: check.skipped.map(stepName).join(', ') })
      );
    }
    if (check.absent.length > 0) {
      lines.push(m.details_text_check_absent({ controls: check.absent.map(stepName).join(', ') }));
    }
    // A mapping's map, as a record takes it, and what it found that a map cannot say, with where
    // the axis rested and where it went.
    if (check.mapping) {
      const { map } = check.map();
      if (Object.keys(map).length > 0) {
        lines.push(m.details_text_map({ map: JSON.stringify(map) }));
      }
      const axes = check.unmapped();
      if (axes.length > 0) {
        const fixed = (n: number) => n.toFixed(2);
        const found = axes.map(
          ({ control, answer }) =>
            `${control} ${answer.numbered} ${fixed(answer.from)} → ${fixed(answer.to)}`
        );
        lines.push(m.details_text_map_axes({ controls: found.join(', ') }));
      }
    }
  }
  // What switched it, for the hardware check (docs/plan.md, WebHID: opt-in, pad by pad); nothing
  // where it was switched already.
  const after = switched?.after;
  const hex = (id: number) => `0x${id.toString(16).padStart(2, '0')}`;
  if (after) {
    const how =
      after.kind === 'feature'
        ? m.details_text_switch_feature({ id: hex(after.id) })
        : m.details_text_switch_output({ id: hex(after.id) });
    lines.push(m.details_text_switch({ result: how }));
  } else if (switched && !switched.full) {
    lines.push(m.details_text_switch({ result: m.details_text_switch_failed() }));
  }
  // How the setup went, for the checks with the pad (docs/plan.md, The Switch 2 Pro Controller).
  if (setup) lines.push(m.details_text_setup({ result: setupResult(setup) }));
  return lines.join('\n');
}

/** How a pad's setup through WebUSB stands, in words: the WebUSB call that failed, with the
 * browser's own error; or how many requests the pad answered, which it did not, and after which
 * its reports came, where they came; and for a pad set up already, how the reads of its memory
 * alone went, where they were written. */
function setupResult(setup: SetupState): string {
  const answers = ({ answered, requests, unanswered }: SetupOutcome) =>
    unanswered.length === 0
      ? m.details_text_setup_answers({ answered: String(answered), requests: String(requests) })
      : m.details_text_setup_answers_missing({
          answered: String(answered),
          requests: String(requests),
          unanswered: unanswered.join(', ')
        });
  switch (setup.phase) {
    case 'looking':
    case 'running':
      return m.details_text_setup_running();
    case 'approval':
      return m.details_text_setup_approval();
    case 'unavailable':
      return m.details_text_setup_unavailable();
    case 'reporting': {
      const { read } = setup;
      if (!read) return m.details_text_setup_none();
      if (read.phase === 'running') return m.details_text_setup_read_running();
      if (read.phase === 'done')
        return m.details_text_setup_read({ answers: answers(read.outcome) });
      return read.at === 'endpoints'
        ? m.details_text_setup_read_endpoints()
        : m.details_text_setup_read_failed({ call: read.call, error: read.error });
    }
    case 'failed':
      return setup.at === 'endpoints'
        ? m.details_text_setup_endpoints()
        : m.details_text_setup_failed({ call: setup.call, error: setup.error });
    case 'done': {
      const { outcome } = setup;
      if (!outcome.reported) return m.details_text_setup_silent({ answers: answers(outcome) });
      return outcome.after
        ? m.details_text_setup_after({ request: outcome.after, answers: answers(outcome) })
        : m.details_text_setup_first({ answers: answers(outcome) });
    }
  }
}

/** What the source can measure of the pad, as the Raw tab lists it: whether it sees every button
 * change, and what its polling rate counts. */
export function measuresOf(info: Pick<DeviceInfo, 'capabilities'>): string[] {
  const { buttonChanges, reportRate } = info.capabilities;
  const changes =
    buttonChanges.kind === 'complete'
      ? m.debug_changes_complete()
      : m.debug_changes_sampled({ ms: (buttonChanges.intervalUs / 1000).toFixed(1) });
  const rates = {
    reports: m.debug_rate_reports,
    state_changes: m.debug_rate_changes,
    capped: m.debug_rate_capped,
    none: m.debug_rate_none
  };
  return [changes, rates[reportRate]()];
}
