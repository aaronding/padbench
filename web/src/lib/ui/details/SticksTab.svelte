<!--
  The Sticks tab (docs/plan.md, Details panel): for each stick, how round its reach is along the
  edge, how far it reached, where it rested after its latest release and how much it wandered
  there, and its drift, how far from centre it reads once let go; then every axis live, with the
  lowest and highest it reached, and the triggers. Reach past full travel on the diagonals is
  normal for a squarish gate, and is noted, never graded.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Axes from '../Axes.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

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
    Record<string, { error: string; edge: string; rest: string; drift: string }>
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
        drift: rest ? percent.format(rest.drift) : '—'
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
      <dd class="num" data-drift>{values?.drift ?? '—'}</dd>
    </dl>
  </section>
{:else}
  <p class="note">{m.sticks_none()}</p>
{/each}
{#if sides.length > 0}
  <p class="note">{m.sticks_drift_note()}</p>
  <p class="note">{m.sticks_note()}</p>
{/if}

{#if controller.info.axes.length > 0}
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

    p {
      margin: 0;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
