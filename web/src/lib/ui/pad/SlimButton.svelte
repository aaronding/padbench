<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import Glyph, { type GlyphName } from './Glyph.svelte';
  import { cutRect } from './shapes';

  // A slim button, a short bar standing or lying, as some pads' small buttons are. Its icon goes
  // on the button (`glyph`) or is printed on the body above it (`print`). Like the other small
  // buttons, it grows when the drawing is narrow.
  let {
    control,
    x,
    y,
    width,
    height,
    glyph,
    print
  }: {
    control: Control;
    x: number;
    y: number;
    width: number;
    height: number;
    glyph?: GlyphName;
    print?: GlyphName;
  } = $props();
</script>

<g class="control slim small" data-control={control} transform="translate({x} {y})">
  <g class="face">
    <path
      class="socket"
      d={cutRect(-width / 2 - 2.5, -height / 2 - 2.5, width + 5, height + 5, 3)}
    />
    <path class="cap" d={cutRect(-width / 2, -height / 2, width, height, 2)} />
    {#if glyph}
      <Glyph name={glyph} size={Math.min(height * 0.8, 12)} />
    {/if}
  </g>
</g>
{#if print}
  <g class="print" transform="translate({x} {y - height / 2 - 10})">
    <Glyph name={print} size={9} />
  </g>
{/if}
