<!--
  The open-world test's Walk tab (docs/plan.md, The open-world test): the left stick walks a figure
  across a map seen from above that never moves, its push the speed, beside the stick's position
  over the three bands, walk, jog and run, the one asked for marked and filling as it is held.
  Beside it, what the stick reports: its wander while held in each band, and how many directions
  it reaches full speed in, from its reach as the Sticks tab traces it. The numbers change at most
  ten times a second.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { OpenWorldTest } from '$lib/input/openworld-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { WALK_BANDS, fullSpeed, type WalkBand } from '$lib/model/openworld';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { arrow } from '../motion-names';
  import Field from './Field.svelte';
  import { eachFrame } from './frames';
  import Reading from './Reading.svelte';
  import TabLayout from './TabLayout.svelte';

  let { test, controller, stick }: { test: OpenWorldTest; controller: Controller; stick: boolean } =
    $props();

  const percent = percentFormat(getLocale());

  const BAND_NAMES: Record<WalkBand, () => string> = {
    walk: m.openworld_walk,
    jog: m.openworld_jog,
    run: m.openworld_run
  };

  /** Landmarks on the map, drawn once where they always are. */
  const LANDMARKS = [
    { x: 22, y: 20, r: 4 },
    { x: 48, y: 78, r: 5 },
    { x: 84, y: 26, r: 3 },
    { x: 112, y: 70, r: 6 },
    { x: 30, y: 52, r: 3 },
    { x: 96, y: 88, r: 3 }
  ];

  /** The stick's position, drawn over its bands at the map's top right. */
  const GAUGE = { x: 138, y: 22, r: 16 } as const;

  function view() {
    const { walker, heading, band, fill } = test.walk;
    const { lx, ly } = test.readings;
    return { x: walker.x, y: walker.y, heading, band, fill, lx, ly };
  }

  function readings() {
    const wander = (band: WalkBand) => test.walk.wander[band].median;
    return {
      walk: wander('walk'),
      jog: wander('jog'),
      run: wander('run'),
      full: fullSpeed(controller.stats.left.reach),
      held: test.walk.held
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!stick) return;
    const pace = new NumberPace();
    return eachFrame((dt, ms) => {
      const { lx, ly } = test.readings;
      test.walk.step(lx, ly, dt);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });

  const wanderText = (value: number | undefined) =>
    value === undefined ? '–' : percent.format(value);
  const asked = $derived(WALK_BANDS[drawn.band]);
  /** A band's ring, its middle and its width, in the gauge's units; run reaches the edge. */
  const ring = (from: number, to: number) => {
    const outer = Math.min(to, 1);
    return { r: ((from + outer) / 2) * GAUGE.r, width: (outer - from) * GAUGE.r };
  };
</script>

<TabLayout how={m.openworld_walk_how()} missing={stick ? undefined : m.openworld_no_left()}>
  {#snippet field()}
    <Field>
      {#each LANDMARKS as mark, i (i)}
        <circle class="landmark" cx={mark.x} cy={mark.y} r={mark.r} />
      {/each}
      <g class="walker" transform="translate({drawn.x} {drawn.y})" data-walker>
        <circle r="3" />
        <line x1="0" y1="0" x2={4.5 * Math.cos(drawn.heading)} y2={4.5 * Math.sin(drawn.heading)} />
      </g>
      <g class="gauge" transform="translate({GAUGE.x} {GAUGE.y})" data-band={asked.band}>
        <circle class="gauge-edge" r={GAUGE.r} />
        {#each WALK_BANDS as band, i (band.band)}
          {@const { r, width } = ring(band.from, band.to)}
          <circle class="band" class:asked={i === drawn.band} {r} stroke-width={width} />
          {#if i === drawn.band}
            <circle
              class="band-fill"
              {r}
              stroke-width={width}
              stroke-dasharray="{2 * Math.PI * r * drawn.fill} {2 * Math.PI * r}"
              transform="rotate(-90)"
            />
          {/if}
        {/each}
        <circle
          class="dot"
          cx={Math.max(-1.2, Math.min(1.2, drawn.lx)) * GAUGE.r}
          cy={Math.max(-1.2, Math.min(1.2, drawn.ly)) * GAUGE.r}
          r="1.4"
        />
      </g>
      <text class="asked" x={GAUGE.x} y={GAUGE.y + GAUGE.r + 7} text-anchor="middle"
        >{BAND_NAMES[asked.band]()}</text
      >
    </Field>
  {/snippet}
  {#snippet readings()}
    <Reading
      name="walk-wander"
      label={m.openworld_wander()}
      value={shown.walk === undefined && shown.jog === undefined && shown.run === undefined
        ? m.shooter_not_yet()
        : m.openworld_wander_value({
            walk: wanderText(shown.walk),
            jog: wanderText(shown.jog),
            run: wanderText(shown.run)
          })}
      about={m.openworld_wander_about()}
    />
    <Reading
      name="full-speed"
      label={m.openworld_full()}
      value={shown.full.seen === 0
        ? m.openworld_full_round()
        : m.openworld_full_value({ reached: String(shown.full.reached) })}
      about={shown.full.weakest
        ? m.openworld_weakest({
            direction: arrow(shown.full.weakest.digit, false),
            reach: percent.format(shown.full.weakest.reach)
          })
        : m.openworld_full_about()}
    />
    <Reading name="walk-held" label={m.openworld_held()} value={String(shown.held)} />
  {/snippet}
</TabLayout>

<style>
  @layer components {
    .landmark {
      fill: color-mix(in oklab, var(--text), transparent 88%);
      stroke: var(--border);
      stroke-width: 0.4;
    }

    .walker {
      fill: var(--accent);
      stroke: var(--accent);
      stroke-width: 1;
    }

    .gauge-edge {
      fill: var(--surface-raised);
      stroke: var(--border);
      stroke-width: 0.4;
    }

    .band {
      fill: none;
      stroke: color-mix(in oklab, var(--text), transparent 88%);
    }

    .band.asked {
      stroke: color-mix(in oklab, var(--accent), transparent 75%);
    }

    .band-fill {
      fill: none;
      stroke: color-mix(in oklab, var(--accent), transparent 40%);
    }

    .dot {
      fill: var(--text);
    }

    .asked {
      font-size: 5px;
      font-weight: 650;
      fill: var(--text);
    }
  }
</style>
