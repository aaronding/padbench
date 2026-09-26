<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { FUNCTION_GLYPHS } from './layouts';
  import Round from './Round.svelte';

  // The small buttons along the top of an arcade stick or a leverless board, centred on x: the
  // stick clicks at the ends, and back, guide and start between them.
  let { labels, x, y }: { labels: LabelSet; x: number; y: number } = $props();

  const glyphs = $derived(FUNCTION_GLYPHS[labels]);
</script>

<Round control="left_stick" x={x - 88} {y} r={11} label={labelOf(labels, 'left_stick')} small />
<Round control="back" x={x - 44} {y} r={11} glyph={glyphs.back} small />
<Round control="guide" {x} {y} r={11} glyph={glyphs.guide} small />
<Round control="start" x={x + 44} {y} r={11} glyph={glyphs.start} small />
<Round control="right_stick" x={x + 88} {y} r={11} label={labelOf(labels, 'right_stick')} small />
