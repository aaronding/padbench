<!--
  Sticks, Edge and roundness: the edges two sticks traced, drawn to scale against their full
  travel, the dashed circle. A round gate's edge stays within a few percent of full travel; a
  squarish gate's reaches full travel on the axes and further on the diagonals, 115% here, as
  its shape makes it.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Figure from '../../Figure.svelte';

  /** Full travel, in the drawing's units. */
  const R = 100;

  /** The outline a stick traces, given how far it reaches in each direction, as a share of its
   * full travel: up is up, as on the screen. */
  function outline(reach: (angle: number) => number): string {
    const STEPS = 144;
    const points = Array.from({ length: STEPS }, (_, i) => {
      const angle = (i / STEPS) * 2 * Math.PI;
      const r = reach(angle) * R;
      return `${(r * Math.cos(angle)).toFixed(1)} ${(-r * Math.sin(angle)).toFixed(1)}`;
    });
    return `M${points.join('L')}Z`;
  }

  /** A round gate: between 98% and 101% of full travel all the way round. */
  const round = outline((angle) => 0.995 + 0.015 * Math.sin(3 * angle + 1));

  /** A squarish gate: a superellipse at full travel on the axes and 115% on the diagonals, where
   * its reach is 2^(1/2 − 1/n). */
  const n = 1 / (0.5 - Math.log2(1.15));
  const squarish = outline((angle) => {
    const c = Math.abs(Math.cos(angle)) ** n;
    const s = Math.abs(Math.sin(angle)) ** n;
    return 1 / (c + s) ** (1 / n);
  });

  const edges = [
    { path: round, words: m.help_sticks_figure_round },
    { path: squarish, words: m.help_sticks_figure_square }
  ];
</script>

<Figure caption="{m.help_sticks_figure_edge()} {m.help_sticks_figure_edge_scale()}">
  {#each edges as edge (edge.path)}
    <div class="drawing">
      <svg viewBox="-120 -120 240 240" aria-hidden="true">
        <line class="cross" x1={-R} x2={R} y1="0" y2="0" />
        <line class="cross" x1="0" x2="0" y1={-R} y2={R} />
        <path class="edge" d={edge.path} />
        <circle class="travel" r={R} />
      </svg>
      <p>{edge.words()}</p>
    </div>
  {/each}
</Figure>

<style>
  @layer components {
    .cross {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .edge {
      fill: var(--accent-soft);
      stroke: var(--accent);
      stroke-width: 1.5;
    }

    .travel {
      fill: none;
      stroke: var(--border);
      stroke-width: 1.2;
      stroke-dasharray: 4 3;
    }
  }
</style>
