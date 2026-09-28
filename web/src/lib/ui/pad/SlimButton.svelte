<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import Glyph, { type GlyphName } from './Glyph.svelte';
  import { cutRect } from './shapes';

  // A slim button, a short bar standing or lying, as some pads' small buttons are. Its icon goes
  // on the button (`glyph`) or is printed on the body above it (`print`), upright, however the
  // button is turned. `turn` leans it, in degrees clockwise, as a DualSense's Create and Options
  // lean with the touchpad's edges. Like the other small buttons, it grows when the drawing is
  // narrow.
  let {
    control,
    x,
    y,
    width,
    height,
    glyph,
    print,
    turn = 0
  }: {
    control: Control;
    x: number;
    y: number;
    width: number;
    height: number;
    glyph?: GlyphName;
    print?: GlyphName;
    turn?: number;
  } = $props();

  // Where the print goes: above the button's top, along the way it leans.
  const printAt = $derived.by(() => {
    const away = height / 2 + 11;
    const angle = (turn * Math.PI) / 180;
    return { x: x + Math.sin(angle) * away, y: y - Math.cos(angle) * away };
  });
</script>

<g class="control slim small" data-control={control} transform="translate({x} {y}) rotate({turn})">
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
  <g class="print" transform="translate({printAt.x} {printAt.y})">
    <Glyph name={print} size={13} />
  </g>
{/if}
