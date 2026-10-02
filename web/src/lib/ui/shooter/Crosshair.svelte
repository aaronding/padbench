<!--
  The shooter test's crosshair: a small ring with a gap at its centre, drawn where the games put
  it, with no trail and no motion of its own.
-->
<script lang="ts">
  let { x, y }: { x: number; y: number } = $props();
</script>

<g class="crosshair" transform="translate({x} {y})" data-crosshair>
  <circle r="2.6" />
  <line x1="-4.6" y1="0" x2="-1.4" y2="0" />
  <line x1="1.4" y1="0" x2="4.6" y2="0" />
  <line x1="0" y1="-4.6" x2="0" y2="-1.4" />
  <line x1="0" y1="1.4" x2="0" y2="4.6" />
</g>

<style>
  @layer components {
    .crosshair {
      fill: none;
      stroke: var(--text);
      stroke-width: 0.6;
    }
  }
</style>
