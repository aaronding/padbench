<!--
  The Sticks tab (docs/plan.md, Details panel): for each stick, how round its reach is along the
  edge, how far it reached, where it rested after its latest release and how much it wandered
  there, and its drift, how far from centre it reads once let go, marked High in words past 10%
  once two releases agree on it; then every axis live, with the lowest and highest it reached, the
  triggers that do not only click in words for screen readers alone. Reach past full travel on the diagonals is normal for a
  squarish gate, and is noted, never graded; nothing is graded good.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { driftHigh } from '$lib/model/rest';
  import { isTrigger, triggerClicks } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Axes from '../Axes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const screen = getScreen();
  /** Whether the device has an axis to show live: one that is not a trigger that only clicks, so
   * the keyboard, whose only axes are such triggers, shows no empty readout. */
  const live = $derived.by(() => {
    const { info } = controller;
    const context = { layout: screen.drawn(info).layout, family: screen.recognise(info).family };
    return info.axes.some((axis, i) => !isTrigger(axis) || !triggerClicks(info, i, context));
  });

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1
  });
  const whole = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 0 });

  const sides = $derived(
    (['left', 'right'] as const).filter(
      (side) =>
        controller.info.axes.some((axis) => axis.id === `${side}x`) &&
        controller.info.axes.some((axis) => axis.id === `${side}y`)
    )
  );

  /** The sticks' numbers, read a few times a second, since the traces are not reactive. */
  let numbers = $state<
    Record<string, { error: string; edge: string; rest: string; drift: string; high: boolean }>
  >({});
  function read(): void {
    const next: typeof numbers = {};
    const now = performance.now() * 1000;
    for (const side of sides) {
      const trace = side === 'left' ? controller.stats.left : controller.stats.right;
      const edge = trace.edge();
      const rest = trace.rest(now);
      next[side] = {
        error: edge ? percent.format(edge.error) : '—',
        edge:
          edge && trace.covered() >= 0.9
            ? m.stick_edge_value({ low: whole.format(edge.low), high: whole.format(edge.high) })
            : m.stick_edge_rotate(),
        rest: rest
          ? m.stick_rest_value({
              offset: percent.format(rest.latest.offset),
              wander: percent.format(rest.latest.wander)
            })
          : '—',
        drift: rest ? percent.format(rest.drift) : '—',
        high: rest !== undefined && driftHigh(rest)
      };
    }
    numbers = next;
  }
  onMount(() => {
    read();
    const timer = setInterval(read, 250);
    return () => clearInterval(timer);
  });

  function reset(): void {
    controller.stats.resetTraces();
    read();
  }
</script>

{#each sides as side (side)}
  {@const values = numbers[side]}
  <section data-stick-numbers={side}>
    <h3>{side === 'left' ? m.stick_left() : m.stick_right()}</h3>
    <dl>
      <dt>{m.sticks_error()}</dt>
      <dd class="num">{values?.error ?? '—'}</dd>
      <dt>{m.stick_edge()}</dt>
      <dd>{values?.edge ?? '—'}</dd>
      <dt>{m.stick_rest()}</dt>
      <dd class="num" data-rest>{values?.rest ?? '—'}</dd>
      <dt>{m.stick_drift()}</dt>
      <dd class="num">
        <span data-drift>{values?.drift ?? '—'}</span>
        {#if values?.high}
          <strong class="high" data-drift-high>{m.stick_drift_high()}</strong>
        {/if}
      </dd>
    </dl>
  </section>
{:else}
  <p class="note">{m.sticks_none()}</p>
{/each}
{#if sides.length > 0}
  <p class="note">{m.sticks_drift_note()}</p>
  <p class="note">{m.sticks_drift_high_note()}</p>
  <p class="note">{m.sticks_note()}</p>
{/if}

{#if live}
  <Axes {controller} {name} {labels} />
{/if}

<p><button type="button" onclick={reset}>{m.sticks_reset()}</button></p>

<style>
  @layer components {
    section {
      display: grid;
      gap: 6px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: minmax(7rem, auto) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
    }

    /* A fault, in words as well as colour, as "pressed" is marked. */
    .high {
      margin-inline-start: 0.5em;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--warn);
    }

    p {
      margin: 0;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
