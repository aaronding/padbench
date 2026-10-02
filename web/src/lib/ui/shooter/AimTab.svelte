<!--
  The shooter test's Aim tab (docs/plan.md, The shooter test): the right stick moves the crosshair
  onto targets that come one at a time, a small one close by, then a larger one across the field,
  each hit by holding the crosshair on it until its ring fills. Beside it, what the stick reports:
  its dead zone, its smallest step, its snap-back when let go from the edge, and the targets hit,
  as context. The numbers change at most ten times a second.
-->
<script lang="ts">
  import type { ShooterTest } from '$lib/input/shooter-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { levels, type SnapBack } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Crosshair from './Crosshair.svelte';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, stick }: { test: ShooterTest; stick: boolean } = $props();

  const percent = percentFormat(getLocale());

  /** What is drawn, each frame. */
  function view() {
    const { crosshair, target, fill } = test.aim;
    return { x: crosshair.x, y: crosshair.y, target, fill };
  }

  /** What the readings say, at most ten times a second. */
  function readings() {
    const s = test.readings.stick;
    return {
      deadZone: s.deadZone,
      smallest: s.smallest,
      step: s.step,
      latest: s.latest,
      worst: s.worst,
      releases: s.releases,
      hits: test.aim.hits
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!stick) return;
    const pace = new NumberPace();
    return eachFrame((dt, ms) => {
      const { x, y } = test.readings;
      test.aim.step(x, y, dt);
      drawn = view();
      if (!pace.due(ms)) return;
      test.readings.stick.settle(ms * 1000);
      shown = readings();
    });
  });

  function snapText(snap: SnapBack): string {
    const overshoot = percent.format(snap.overshoot);
    return snap.frames === undefined
      ? m.shooter_snap_unrested({ overshoot })
      : m.shooter_snap_value({ overshoot, frames: String(snap.frames) });
  }

  /** Where the ring is filled to, as a dash along its circumference. */
  const dash = $derived(2 * Math.PI * (drawn.target.r + 1.4));
</script>

<TabLayout how={m.shooter_aim_how()} missing={stick ? undefined : m.shooter_no_stick()}>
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
      name="dead-zone"
      label={m.shooter_dead_zone()}
      value={shown.smallest === undefined
        ? m.shooter_not_yet()
        : shown.deadZone === 0
          ? m.shooter_none_from({ value: percent.format(shown.smallest) })
          : percent.format(shown.deadZone ?? 0)}
      about={m.shooter_dead_zone_about()}
    />
    <Reading
      name="step"
      label={m.shooter_step()}
      value={shown.step === undefined
        ? m.shooter_not_yet()
        : m.shooter_step_value({
            step: percent.format(shown.step),
            levels: String(levels(shown.step, 2))
          })}
      about={m.shooter_step_about()}
    />
    <Reading
      name="snap-back"
      label={m.shooter_snap()}
      value={shown.latest ? snapText(shown.latest) : m.shooter_snap_waiting()}
      about={shown.worst && shown.releases > 1
        ? m.shooter_snap_worst({ worst: snapText(shown.worst), count: String(shown.releases) })
        : m.shooter_snap_about()}
    />
    <Reading name="hits" label={m.shooter_hits()} value={String(shown.hits)} />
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
