<!--
  The open-world test's Camera tab (docs/plan.md, The open-world test): the right stick moves a
  camera's frame across a panorama that never pans, its push the speed, slow enough that a light
  push creeps, with a meter of its push across under it, the slow band marked either way. Beside
  it, what the stick reports: its slow levels and its wobble while panning, and the pans across,
  as context. The numbers change at most ten times a second.
-->
<script lang="ts">
  import type { OpenWorldTest } from '$lib/input/openworld-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { SLOW_FROM, SLOW_TO, VIEW } from '$lib/model/openworld';
  import { FIELD } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, stick }: { test: OpenWorldTest; stick: boolean } = $props();

  const percent = percentFormat(getLocale());

  /** The panorama's hills, drawn once across the field. */
  const HILLS =
    'M0 70 L14 58 L26 64 L40 48 L56 62 L70 54 L84 66 L100 44 L116 60 L130 52 L146 64 L160 56 L160 100 L0 100 Z';
  const FAR =
    'M0 62 L18 54 L34 58 L52 46 L68 52 L90 40 L108 50 L124 44 L142 52 L160 46 L160 100 L0 100 Z';

  function view() {
    const { x, y } = test.camera;
    return { x, y, rx: test.readings.rx };
  }

  function readings() {
    return {
      levels: test.readings.slow.count,
      wobble: test.camera.wander.median,
      holds: test.camera.wander.holds.length,
      pans: test.camera.pans
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!stick) return;
    const pace = new NumberPace();
    return eachFrame((dt, ms) => {
      const { rx, ry } = test.readings;
      test.camera.step(rx, ry, dt);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });

  /** Where a push across sits on the meter, from 0 at the left to 100 at the right, in percent. */
  const at = (v: number) => (Math.max(-1, Math.min(1, v)) + 1) * 50;
</script>

<TabLayout how={m.openworld_camera_how()} missing={stick ? undefined : m.shooter_no_stick()}>
  {#snippet field()}
    <Field>
      <path class="far" d={FAR} />
      <path class="hills" d={HILLS} />
      <g class="frame" transform="translate({drawn.x} {drawn.y})" data-frame>
        <rect width={VIEW.width} height={VIEW.height} />
        <path
          class="corners"
          d="M0 5 V0 H5 M{VIEW.width - 5} 0 H{VIEW.width} V5 M{VIEW.width} {VIEW.height -
            5} V{VIEW.height} H{VIEW.width - 5} M5 {VIEW.height} H0 V{VIEW.height - 5}"
        />
      </g>
      <line class="horizon" x1="0" y1="40" x2={FIELD.width} y2="40" />
    </Field>
    <div class="meter" aria-hidden="true" dir="ltr">
      <span
        class="slow"
        style:inset-inline-start="{at(-SLOW_TO)}%"
        style:inline-size="{(SLOW_TO - SLOW_FROM) * 50}%"
      ></span>
      <span
        class="slow"
        style:inset-inline-start="{at(SLOW_FROM)}%"
        style:inline-size="{(SLOW_TO - SLOW_FROM) * 50}%"
      ></span>
      <span class="centre"></span>
      <span class="push" style:inset-inline-start="{at(drawn.rx)}%"></span>
    </div>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="slow-levels"
      label={m.openworld_slow_levels()}
      value={shown.levels === 0 ? m.shooter_not_yet() : String(shown.levels)}
      about={m.openworld_slow_levels_about()}
    />
    <Reading
      name="wobble"
      label={m.openworld_wobble()}
      value={shown.wobble === undefined
        ? m.shooter_not_yet()
        : m.racing_median({ value: percent.format(shown.wobble), count: String(shown.holds) })}
      about={m.openworld_wobble_about()}
    />
    <Reading name="pans" label={m.openworld_pans()} value={String(shown.pans)} />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .far {
      fill: color-mix(in oklab, var(--text), transparent 92%);
    }

    .hills {
      fill: color-mix(in oklab, var(--text), transparent 84%);
    }

    .horizon {
      stroke: var(--border-subtle);
      stroke-width: 0.3;
    }

    .frame rect {
      fill: color-mix(in oklab, var(--accent), transparent 88%);
      stroke: var(--accent);
      stroke-width: 0.4;
    }

    .corners {
      fill: none;
      stroke: var(--accent);
      stroke-width: 1.2;
    }

    /* The push across, from full left to full right, with the slow band marked either way. The
       meter reads as the stick does, left on the left, in every language. */
    .meter {
      position: relative;
      block-size: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .slow {
      position: absolute;
      inset-block: 0;
      background: color-mix(in oklab, var(--accent), transparent 75%);
    }

    .centre {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 50%;
      inline-size: 1px;
      background: var(--text-muted);
    }

    .push {
      position: absolute;
      inset-block: -3px;
      inline-size: 3px;
      margin-inline-start: -1px;
      background: var(--text);
    }
  }
</style>
