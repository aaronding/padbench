<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { FUNCTION_GLYPHS } from './layouts';
  import Round from './Round.svelte';

  // The small buttons along the top of an arcade stick or a leverless board, centred on x, 44
  // apart: the stick clicks at the ends, and back, guide and start between them, with the
  // touchpad's button after back where the board has one.
  let {
    labels,
    x,
    y,
    touchpad = false
  }: { labels: LabelSet; x: number; y: number; touchpad?: boolean } = $props();

  const glyphs = $derived(FUNCTION_GLYPHS[labels]);
  /** How far the row's halves move apart for the touchpad's button between them. */
  const half = $derived(touchpad ? 22 : 0);
</script>

<Round
  control="left_stick"
  x={x - 88 - half}
  {y}
  r={11}
  label={labelOf(labels, 'left_stick')}
  small
/>
<Round control="back" x={x - 44 - half} {y} r={11} glyph={glyphs.back} small />
{#if touchpad}
  <Round control="touchpad" x={x - half} {y} r={11} glyph="touchpad" small />
{/if}
<Round control="guide" x={x + half} {y} r={11} glyph={glyphs.guide} small />
<Round control="start" x={x + 44 + half} {y} r={11} glyph={glyphs.start} small />
<Round
  control="right_stick"
  x={x + 88 + half}
  {y}
  r={11}
  label={labelOf(labels, 'right_stick')}
  small
/>
