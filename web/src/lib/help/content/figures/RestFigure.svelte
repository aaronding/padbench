<!--
  Sticks, Rest and drift: two sticks resting 8% from centre, one inside a 15% dead zone and one
  outside a 5% one, drawn to scale, with the outer circle the stick's full travel.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Figure from '../../Figure.svelte';

  /** Full travel, in the drawing's units. */
  const R = 100;

  /** Where both sticks rest: 8% of their travel from centre, up and to the right. */
  const rest = { x: R * 0.08 * Math.cos(Math.PI / 6), y: -R * 0.08 * Math.sin(Math.PI / 6) };

  const zones = [
    { radius: 0.15, words: m.help_sticks_figure_inside },
    { radius: 0.05, words: m.help_sticks_figure_outside }
  ];
</script>

<Figure caption="{m.help_sticks_figure_rest()} {m.help_sticks_figure_rest_scale()}">
  {#each zones as zone (zone.radius)}
    <div class="drawing">
      <svg viewBox="-110 -110 220 220" aria-hidden="true">
        <circle class="travel" r={R} />
        <line class="cross" x1={-R} x2={R} y1="0" y2="0" />
        <line class="cross" x1="0" x2="0" y1={-R} y2={R} />
        <circle class="zone" r={zone.radius * R} />
        <circle class="rest" cx={rest.x} cy={rest.y} r="3.5" />
      </svg>
      <p>{zone.words()}</p>
    </div>
  {/each}
</Figure>

<style>
  @layer components {
    .travel {
      fill: var(--surface);
      stroke: var(--border);
      stroke-width: 1.2;
    }

    .cross {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .zone {
      fill: var(--accent-soft);
      stroke: var(--accent);
      stroke-width: 1;
      stroke-dasharray: 3 2.5;
    }

    .rest {
      fill: var(--accent);
    }
  }
</style>
