<!--
  The racing test's Pedals tab (docs/plan.md, The racing test): the brake and the throttle as two
  gauges, the brake's on the left as a car's is, each filled to its trigger's travel, and the band
  to hold the pedal in, on the one asked for, filling as it is held. Beside them, what each pedal
  reports: its range, its levels, its wander while held and the biggest gap in its travel. The
  numbers change at most ten times a second.
-->
<script lang="ts">
  import type { RacingTest } from '$lib/input/racing-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { BANDS, BAND_HALF, type Pedal } from '$lib/model/racing';
  import { levels } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let {
    test,
    pedals,
    labels
  }: { test: RacingTest; pedals: readonly Pedal[]; labels: Record<Pedal, string> } = $props();

  const percent = percentFormat(getLocale());

  const NAMES: Record<Pedal, () => string> = {
    throttle: m.racing_throttle,
    brake: m.racing_brake
  };
  /** The brake on the left, as a car's is. */
  const ORDER: readonly Pedal[] = ['brake', 'throttle'];

  function view() {
    const { pedal, band, fill } = test.pedals;
    const p = test.readings.pedals;
    return { pedal, band: BANDS[band], fill, throttle: p.throttle.value, brake: p.brake.value };
  }

  function readings() {
    const each = (pedal: Pedal) => {
      const { readings: r, gaps } = test.readings.pedals[pedal];
      const wander = test.pedals.wander[pedal];
      return {
        low: r.low,
        high: r.high,
        step: r.step,
        wander: wander.median,
        holds: wander.holds.length,
        gap: gaps.biggest
      };
    };
    return { throttle: each('throttle'), brake: each('brake') };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (pedals.length === 0) return;
    const pace = new NumberPace();
    return eachFrame((dt, ms) => {
      const p = test.readings.pedals;
      const values: Partial<Record<Pedal, number>> = {};
      for (const pedal of pedals) values[pedal] = p[pedal].value;
      test.pedals.step(values, dt);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });

  const shownPedals = $derived(ORDER.filter((pedal) => pedals.includes(pedal)));
</script>

<TabLayout
  how={m.racing_pedals_how()}
  missing={pedals.length > 0 ? undefined : m.racing_no_pedals()}
>
  {#snippet field()}
    <div class="gauges" aria-hidden="true">
      {#each shownPedals as pedal (pedal)}
        {@const active = drawn.pedal === pedal}
        <div class="gauge" class:active data-pedal={pedal}>
          <div class="track">
            <div
              class="fill"
              style:block-size="{Math.max(0, Math.min(1, drawn[pedal])) * 100}%"
            ></div>
            {#if active}
              <div
                class="band"
                style:inset-block-end="{(drawn.band - BAND_HALF) * 100}%"
                style:block-size="{2 * BAND_HALF * 100}%"
              >
                <div class="band-fill" style:inline-size="{drawn.fill * 100}%"></div>
              </div>
            {/if}
          </div>
          <span class="name">{NAMES[pedal]()} <span class="label">{labels[pedal]}</span></span>
        </div>
      {/each}
    </div>
  {/snippet}
  {#snippet readings()}
    {#each shownPedals.toReversed() as pedal (pedal)}
      {@const r = shown[pedal]}
      {@const name = NAMES[pedal]()}
      {@const count = levels(r.step, 1)}
      <Reading
        name="{pedal}-range"
        label={m.racing_pedal_range({ pedal: name })}
        value={r.low === undefined || r.high === undefined
          ? m.shooter_not_yet()
          : m.shooter_range_value({ low: percent.format(r.low), high: percent.format(r.high) })}
      />
      <Reading
        name="{pedal}-levels"
        label={m.racing_pedal_levels({ pedal: name })}
        value={count === undefined
          ? m.shooter_not_yet()
          : count === 2
            ? m.shooter_levels_digital()
            : String(count)}
      />
      <Reading
        name="{pedal}-wander"
        label={m.racing_pedal_wander({ pedal: name })}
        value={r.wander === undefined
          ? m.shooter_not_yet()
          : m.racing_median({ value: percent.format(r.wander), count: String(r.holds) })}
      />
      <Reading
        name="{pedal}-gap"
        label={m.racing_pedal_gap({ pedal: name })}
        value={r.gap === undefined ? m.racing_gap_ease() : percent.format(r.gap)}
        about={m.racing_gap_about()}
      />
    {/each}
  {/snippet}
</TabLayout>

<style>
  @layer components {
    /* The gauges sit in a still frame the size of the games' fields. */
    .gauges {
      display: flex;
      justify-content: center;
      gap: 48px;
      aspect-ratio: 16 / 10;
      padding-block: 16px 10px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .gauge {
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      justify-items: center;
      gap: 8px;
      inline-size: 64px;
    }

    .track {
      position: relative;
      inline-size: 40px;
      block-size: 100%;
      border: 1px solid var(--border);
      background: color-mix(in oklab, var(--text), transparent 94%);
    }

    .gauge.active .track {
      border-color: var(--accent);
    }

    .fill {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      background: var(--text-muted);
    }

    .gauge.active .fill {
      background: var(--accent);
    }

    .band {
      position: absolute;
      inset-inline: -6px;
      border: 1px solid var(--text);
      background: color-mix(in oklab, var(--accent), transparent 80%);
    }

    .band-fill {
      block-size: 100%;
      background: color-mix(in oklab, var(--text), transparent 55%);
    }

    .name {
      font-size: 12px;
      font-weight: 650;
      white-space: nowrap;
    }

    .label {
      font-weight: 400;
      color: var(--text-muted);
    }
  }
</style>
