<!--
  The shooter test's field (docs/plan.md, The shooter test): a flat, fixed frame in its own units,
  160 by 100, with a faint grid that never moves, so the eye always has something still to rest
  on while the crosshair and the targets move over it. It is drawn, not read: the readings beside
  it say what it measures, so it is hidden from screen readers.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { FIELD } from '$lib/model/shooter';

  let { children }: { children: Snippet } = $props();

  const lines = [20, 40, 60, 80, 100, 120, 140];
  const rows = [25, 50, 75];
</script>

<svg
  class="field"
  viewBox="0 0 {FIELD.width} {FIELD.height}"
  aria-hidden="true"
  focusable="false"
  data-field
>
  <rect class="ground" x="0" y="0" width={FIELD.width} height={FIELD.height} />
  {#each lines as x (x)}
    <line class="grid" x1={x} y1="0" x2={x} y2={FIELD.height} />
  {/each}
  {#each rows as y (y)}
    <line class="grid" x1="0" y1={y} x2={FIELD.width} y2={y} />
  {/each}
  {@render children()}
</svg>

<style>
  @layer components {
    .field {
      display: block;
      inline-size: 100%;
      block-size: auto;
      aspect-ratio: 16 / 10;
      border: 1px solid var(--border);
      user-select: none;
    }

    .ground {
      fill: var(--surface);
    }

    .grid {
      stroke: var(--border-subtle);
      stroke-width: 0.25;
    }
  }
</style>
