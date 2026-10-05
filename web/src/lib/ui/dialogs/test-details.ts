// The test details, as plain text someone can paste into an email or a report (docs/plan.md,
// Feedback): the versions, the browser or the app, the source, and the recording a pad plays from,
// where it does, the controller's reported id, mapping and key, the model it was recognised as and
// what it presents as, what was measured, how the player answered the light test and the motor
// test's sweeps, and how a switch to the pad's full report went.
// Built only when shown, never sent by PadBench itself.

import { version } from '../../../../package.json';
import type { SourceKind } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import type { LabelSet } from '$lib/model/controls';
import { countsChatter } from '$lib/model/stats';
import type { Recognition } from '$lib/model/models';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime';
import { drawnControls } from '../drawn';
import type { Layout } from '../pad/layouts';
import type { Skin } from '../pad/skins';
import type { SwitchResult } from '$lib/input/hid/reader';
import type { LightAnswers, MotorKey, SweepAnswers } from '../pad-writes.svelte';

export { version };

const sourceName: Record<SourceKind, () => string> = {
  gamepad: m.source_name_gamepad,
  webhid: m.source_name_webhid,
  keyboard: m.source_name_keyboard,
  engine: m.source_name_engine
};

export function testDetails(
  controller: Controller | undefined,
  drawn: { layout: Layout; labels: LabelSet; skin?: Skin } | undefined,
  {
    app,
    agent,
    name,
    known,
    lights,
    sweeps,
    switched
  }: {
    app: boolean;
    agent: string;
    name: string;
    known?: Pick<Recognition, 'model' | 'presentsAs'>;
    /** How the player answered the light test, and the motor test's sweeps, where they did. */
    lights?: LightAnswers;
    sweeps?: SweepAnswers;
    /** How the pad's latest switch to its full report went, where there was one. */
    switched?: SwitchResult;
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
  if (known?.model) lines.push(m.details_text_model({ model: known.model.id }));
  if (known?.presentsAs) lines.push(m.details_text_presents_as({ name: known.presentsAs }));
  const measured =
    info.capabilities.reportRate === 'none'
      ? m.details_text_rate_none()
      : rate
        ? `${Math.round(rate.hz)} Hz (${rate.kind})`
        : m.details_text_rate_counting();
  lines.push(m.details_text_rate({ rate: measured }));
  const all = drawnControls(info, drawn.layout, drawn.labels, drawn.skin);
  const seen = all.filter(({ control }) => stats.presses.has(control.id)).length;
  lines.push(
    m.details_text_seen({
      seen: String(seen),
      total: String(all.length),
      bounces: countsChatter(info.capabilities.buttonChanges)
        ? String(stats.bounceCount)
        : m.details_text_chatter_unmeasurable()
    })
  );
  const result = (saw: boolean) => (saw ? m.light_seen() : m.light_unseen());
  if (lights?.light !== undefined)
    lines.push(m.details_text_light({ result: result(lights.light) }));
  if (lights?.players !== undefined) {
    lines.push(m.details_text_players({ result: result(lights.players) }));
  }
  if (lights?.home !== undefined) lines.push(m.details_text_home({ result: result(lights.home) }));
  // Each grip's motor, then an Xbox pad's trigger motors.
  const motors: Record<MotorKey, () => string> = {
    left: m.motors_left,
    right: m.motors_right,
    both: m.motors_both,
    'left-trigger': m.motors_left_trigger,
    'right-trigger': m.motors_right_trigger,
    'both-trigger': m.motors_both_trigger
  };
  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent' });
  for (const [motor, name] of Object.entries(motors) as [MotorKey, () => string][]) {
    const answer = sweeps?.[motor];
    if (answer === undefined) continue;
    const felt =
      'rose' in answer
        ? answer.rose
          ? m.motors_rose()
          : m.motors_not_rose()
        : answer.feltAt === null
          ? m.motors_not_felt()
          : m.motors_felt_at({ strength: percent.format(answer.feltAt) });
    lines.push(m.details_text_sweep({ side: name(), result: felt }));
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
  return lines.join('\n');
}
