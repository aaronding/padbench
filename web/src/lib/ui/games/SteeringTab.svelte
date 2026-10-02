<!--
  The racing test's Steering tab (docs/plan.md, The racing test): a road seen from above that never
  scrolls or turns, with a car that slides across it as the left stick tilts across, its full
  travel the road's width, and strips to hold the car in, one at a time, each filling as it is
  held. Beside it, what the stick reports: where it rests, as the Sticks tab measures it, its reach
  each way, its wander while held, and its smallest step. The numbers change at most ten times a
  second.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { RacingTest } from '$lib/input/racing-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { STRIP_HALF } from '$lib/model/racing';
  import { FIELD, levels } from '$lib/model/shooter';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let {
    test,
    controller,
    steering
  }: { test: RacingTest; controller: Controller; steering: boolean } = $props();

  const percent = percentFormat(getLocale());

  /** The road, across the field's middle, and where the car runs on it. */
  const ROAD = { left: 20, width: 120 } as const;
  const CAR = { width: 8, height: 14, y: 66 } as const;
  /** Half the road the car's centre can travel, keeping it on the road. */
  const HALF = (ROAD.width - CAR.width) / 2;
  const middle = FIELD.width / 2;

  function view() {
    const { x, strip, fill } = test.steering;
    return { x, strip, fill };
  }

  function readings(ms: number) {
    const r = test.readings;
    return {
      rests: controller.stats.left.drift(ms * 1000),
      left: r.left,
      right: r.right,
      step: r.step,
      wander: test.steering.wander.median,
      holds: test.steering.wander.holds.length,
      held: test.steering.held
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings(0));

  $effect(() => {
    if (!steering) return;
    const pace = new NumberPace();
    return eachFrame((dt, ms) => {
      test.steering.step(test.readings.x, dt);
      drawn = view();
      if (pace.due(ms)) shown = readings(ms);
    });
  });
</script>

<TabLayout how={m.racing_steering_how()} missing={steering ? undefined : m.racing_no_stick()}>
  {#snippet field()}
    <Field>
      <rect class="road" x={ROAD.left} y="0" width={ROAD.width} height={FIELD.height} />
      <line class="centre" x1={middle} y1="0" x2={middle} y2={FIELD.height} />
      <g data-strip={drawn.strip.toFixed(2)}>
        <rect
          class="strip"
          x={middle + (drawn.strip - STRIP_HALF) * HALF}
          y="0"
          width={2 * STRIP_HALF * HALF}
          height={FIELD.height}
        />
        <rect
          class="strip-fill"
          x={middle + (drawn.strip - STRIP_HALF) * HALF}
          y={FIELD.height * (1 - drawn.fill)}
          width={2 * STRIP_HALF * HALF}
          height={FIELD.height * drawn.fill}
        />
      </g>
      <rect
        class="car"
        x={middle + drawn.x * HALF - CAR.width / 2}
        y={CAR.y}
        width={CAR.width}
        height={CAR.height}
        rx="2"
        data-car
      />
    </Field>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="rests"
      label={m.racing_rests()}
      value={shown.rests === undefined
        ? m.racing_let_go()
        : m.racing_rests_value({ value: percent.format(shown.rests) })}
      about={m.racing_rests_about()}
    />
    <Reading
      name="reach"
      label={m.racing_reach()}
      value={shown.left === undefined || shown.right === undefined
        ? m.shooter_not_yet()
        : m.racing_reach_value({
            left: percent.format(shown.left),
            right: percent.format(shown.right)
          })}
    />
    <Reading
      name="wander"
      label={m.racing_wander()}
      value={shown.wander === undefined
        ? m.shooter_not_yet()
        : m.racing_median({ value: percent.format(shown.wander), count: String(shown.holds) })}
      about={m.racing_wander_about()}
    />
    <Reading
      name="steering-step"
      label={m.shooter_step()}
      value={shown.step === undefined
        ? m.shooter_not_yet()
        : m.shooter_step_value({
            step: percent.format(shown.step),
            levels: String(levels(shown.step, 2))
          })}
      about={m.shooter_step_about()}
    />
    <Reading name="held" label={m.racing_held()} value={String(shown.held)} />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .road {
      fill: color-mix(in oklab, var(--text), transparent 92%);
      stroke: var(--border);
      stroke-width: 0.6;
    }

    .centre {
      stroke: var(--border);
      stroke-width: 0.5;
      stroke-dasharray: 4 4;
    }

    .strip {
      fill: color-mix(in oklab, var(--accent), transparent 85%);
      stroke: var(--accent);
      stroke-width: 0.4;
    }

    .strip-fill {
      fill: color-mix(in oklab, var(--accent), transparent 65%);
    }

    .car {
      fill: var(--text);
    }
  }
</style>
