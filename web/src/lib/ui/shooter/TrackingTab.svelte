<!--
  The shooter test's Tracking tab (docs/plan.md, The shooter test): a target goes round a circle at
  an even, slow pace, one lap each way in turn, slower still where the system asks for less
  motion, for the crosshair to follow, which needs every angle of the stick. Beside it, the angles
  the stick reached, its axial dead zone, and the time on target, as context. The numbers change
  at most ten times a second.
-->
<script lang="ts">
  import type { ShooterTest } from '$lib/input/shooter-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import {
    ANGLE_SECTORS,
    FIELD,
    LAP_US,
    REDUCED_LAP_US,
    TRACK_RADIUS,
    TRACK_TARGET
  } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Crosshair from './Crosshair.svelte';
  import Field from './Field.svelte';
  import { eachFrame, reducedMotion } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, stick }: { test: ShooterTest; stick: boolean } = $props();

  const percent = percentFormat(getLocale());

  function view() {
    const { crosshair, target } = test.tracking;
    return { x: crosshair.x, y: crosshair.y, tx: target.x, ty: target.y };
  }

  function readings() {
    const s = test.readings.stick;
    return {
      angles: s.angles,
      axial: s.axialDeadZone,
      lean: s.lean,
      onTarget: test.tracking.onTarget
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!stick) return;
    const pace = new NumberPace();
    const lap = reducedMotion() ? REDUCED_LAP_US : LAP_US;
    return eachFrame((dt, ms) => {
      const { x, y } = test.readings;
      test.tracking.step(x, y, dt, lap);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });
</script>

<TabLayout how={m.shooter_tracking_how()} missing={stick ? undefined : m.shooter_no_stick()}>
  {#snippet field()}
    <Field>
      <circle class="path" cx={FIELD.width / 2} cy={FIELD.height / 2} r={TRACK_RADIUS} />
      <circle class="target" cx={drawn.tx} cy={drawn.ty} r={TRACK_TARGET} data-target="tracked" />
      <Crosshair x={drawn.x} y={drawn.y} />
    </Field>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="angles"
      label={m.shooter_angles()}
      value={m.shooter_angles_value({
        count: String(shown.angles),
        of: String(ANGLE_SECTORS)
      })}
      about={m.shooter_angles_about()}
    />
    <Reading
      name="axial"
      label={m.shooter_axial()}
      value={shown.lean === undefined
        ? m.shooter_not_yet()
        : shown.axial === 0
          ? m.shooter_none_from({ value: percent.format(shown.lean) })
          : percent.format(shown.axial ?? 0)}
      about={m.shooter_axial_about()}
    />
    <Reading
      name="on-target"
      label={m.shooter_on_target()}
      value={shown.onTarget === undefined ? m.shooter_not_yet() : percent.format(shown.onTarget)}
    />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .path {
      fill: none;
      stroke: var(--border);
      stroke-width: 0.4;
      stroke-dasharray: 1.5 2;
    }

    .target {
      fill: color-mix(in oklab, var(--accent), transparent 80%);
      stroke: var(--accent);
      stroke-width: 0.6;
    }
  }
</style>
