<!--
  The shooter test's Gyro aim tab (docs/plan.md, The shooter test): Aim's targets, aimed by turning
  the pad instead of with the stick, its drift at rest taken off so the crosshair does not creep.
  Beside it, what the gyroscope reports: its drift and noise at rest, its smallest step, and the
  targets hit, as context. Through the Gamepad API, which passes on no motion, and for a pad with
  no motion sensors, it says so instead. The numbers change at most ten times a second.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { readsMotion, type ShooterTest } from '$lib/input/shooter-test.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { hasNoMotion } from '$lib/model/motion';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Crosshair from './Crosshair.svelte';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, info }: { test: ShooterTest; info: DeviceInfo } = $props();

  const read = $derived(readsMotion(info));
  const missing = $derived(
    read ? undefined : hasNoMotion(info) ? m.shooter_gyro_none() : m.shooter_gyro_unread()
  );
  const rate = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });

  function view() {
    const { crosshair, target, fill } = test.gyroAim;
    return { x: crosshair.x, y: crosshair.y, target, fill };
  }

  function readings() {
    const g = test.readings.gyro;
    return { drift: g.drift, noise: g.noise, step: g.step, hits: test.gyroAim.hits };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!read) return;
    const pace = new NumberPace();
    // What turned before the tab was shown is no aim.
    test.readings.gyro.take();
    return eachFrame((dt, ms) => {
      const { yaw, pitch } = test.readings.gyro.take();
      test.gyroAim.turn(yaw, pitch, dt);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });

  const dash = $derived(2 * Math.PI * (drawn.target.r + 1.4));
</script>

<TabLayout how={m.shooter_gyro_how()} {missing}>
  {#snippet field()}
    <Field>
      <g class="target" data-target={drawn.target.kind}>
        <circle class="disc" cx={drawn.target.x} cy={drawn.target.y} r={drawn.target.r} />
        <circle
          class="ring"
          cx={drawn.target.x}
          cy={drawn.target.y}
          r={drawn.target.r + 1.4}
          stroke-dasharray="{dash * drawn.fill} {dash}"
          transform="rotate(-90 {drawn.target.x} {drawn.target.y})"
        />
      </g>
      <Crosshair x={drawn.x} y={drawn.y} />
    </Field>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="gyro-drift"
      label={m.shooter_gyro_drift()}
      value={shown.drift
        ? m.shooter_gyro_drift_value({
            yaw: rate.format(shown.drift.yaw),
            pitch: rate.format(shown.drift.pitch)
          })
        : m.shooter_gyro_lay_still()}
      about={m.shooter_gyro_drift_about()}
    />
    <Reading
      name="gyro-noise"
      label={m.shooter_gyro_noise()}
      value={shown.noise === undefined
        ? m.shooter_gyro_lay_still()
        : m.shooter_gyro_rate({ rate: rate.format(shown.noise) })}
      about={m.shooter_gyro_noise_about()}
    />
    <Reading
      name="gyro-step"
      label={m.shooter_step()}
      value={shown.step === undefined
        ? m.shooter_not_yet()
        : m.shooter_gyro_rate({ rate: rate.format(shown.step) })}
      about={m.shooter_step_about()}
    />
    <Reading name="gyro-hits" label={m.shooter_hits()} value={String(shown.hits)} />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .disc {
      fill: color-mix(in oklab, var(--accent), transparent 80%);
      stroke: var(--accent);
      stroke-width: 0.5;
    }

    .ring {
      fill: none;
      stroke: var(--accent);
      stroke-width: 1.2;
    }
  }
</style>
