<!--
  The shooter test's Rapid fire tab (docs/plan.md, The shooter test): each pull of the right
  trigger that padbench counts as pressed leaves a mark on the target, with a meter of the
  trigger's travel under it, where it counts as pressed and released marked. Beside it, what the
  trigger reports: its range, its levels, how far a pull goes and how far it comes back, and the
  pulls and pulls a second, as context. The numbers change at most ten times a second.
-->
<script lang="ts">
  import { TRIGGER_PRESS, TRIGGER_RELEASE } from '$lib/input/contract';
  import type { ShooterTest } from '$lib/input/shooter-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { FIELD, levels } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, trigger }: { test: ShooterTest; trigger: boolean } = $props();

  const percent = percentFormat(getLocale());
  const rate = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });

  function view() {
    return { pull: test.readings.pull, marks: [...test.rapid.marks] };
  }

  function readings(ms: number) {
    const t = test.readings.trigger;
    return {
      low: t.low,
      high: t.high,
      step: t.step,
      pulls: t.pulls,
      peak: t.peak,
      peaks: t.peaks.length,
      back: t.comesBackTo,
      lows: t.lows.length,
      rate: t.rate(ms * 1000)
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings(0));

  $effect(() => {
    if (!trigger) return;
    const pace = new NumberPace();
    let marked = -1;
    return eachFrame((_dt, ms) => {
      const pulls = test.readings.trigger.pulls;
      test.rapid.follow(pulls);
      if (pulls !== marked || drawn.pull !== test.readings.pull) {
        marked = pulls;
        drawn = view();
      }
      if (pace.due(ms)) shown = readings(ms);
    });
  });

  const levelCount = $derived(levels(shown.step, 1));
</script>

<TabLayout how={m.shooter_rapid_how()} missing={trigger ? undefined : m.shooter_no_trigger()}>
  {#snippet field()}
    <Field>
      {#each [24, 16, 8] as r (r)}
        <circle class="ring" cx={FIELD.width / 2} cy={FIELD.height / 2} {r} />
      {/each}
      {#each drawn.marks as mark (mark.id)}
        <circle class="mark" cx={mark.x} cy={mark.y} r="1.3" />
      {/each}
    </Field>
    <div class="meter" aria-hidden="true">
      <div class="fill" style:inline-size="{Math.max(0, Math.min(1, drawn.pull)) * 100}%"></div>
      <span class="tick" style:inset-inline-start="{TRIGGER_RELEASE * 100}%"></span>
      <span class="tick press" style:inset-inline-start="{TRIGGER_PRESS * 100}%"></span>
    </div>
    <p class="note">
      {m.shooter_rapid_points({
        press: percent.format(TRIGGER_PRESS),
        release: percent.format(TRIGGER_RELEASE)
      })}
    </p>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="range"
      label={m.shooter_range()}
      value={shown.low === undefined || shown.high === undefined
        ? m.shooter_not_yet()
        : m.shooter_range_value({
            low: percent.format(shown.low),
            high: percent.format(shown.high)
          })}
    />
    <Reading
      name="levels"
      label={m.shooter_levels()}
      value={levelCount === undefined
        ? m.shooter_not_yet()
        : levelCount === 2
          ? m.shooter_levels_digital()
          : String(levelCount)}
      about={m.shooter_levels_about()}
    />
    <Reading
      name="peak"
      label={m.shooter_peak()}
      value={shown.peak === undefined
        ? m.shooter_not_yet()
        : m.shooter_median({ value: percent.format(shown.peak), count: String(shown.peaks) })}
    />
    <Reading
      name="back"
      label={m.shooter_back()}
      value={shown.back === undefined
        ? m.shooter_not_yet()
        : m.shooter_median({ value: percent.format(shown.back), count: String(shown.lows) })}
      about={m.shooter_back_about()}
    />
    <Reading
      name="pulls"
      label={m.shooter_pulls()}
      value={m.shooter_pulls_value({ count: String(shown.pulls), rate: rate.format(shown.rate) })}
    />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .ring {
      fill: none;
      stroke: var(--border);
      stroke-width: 0.6;
    }

    .mark {
      fill: var(--accent);
    }

    .meter {
      position: relative;
      block-size: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .fill {
      block-size: 100%;
      background: var(--accent);
    }

    .tick {
      position: absolute;
      inset-block: -3px;
      inline-size: 1px;
      background: var(--text-muted);
    }

    .tick.press {
      background: var(--text);
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
