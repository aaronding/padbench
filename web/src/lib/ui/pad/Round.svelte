<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import Glyph, { glyphFor, type GlyphName } from './Glyph.svelte';

  // A round button: a face button, an arcade button, or a small function button. `turn` rotates
  // its glyph, for arrows. `small` marks a function button, which grows when the drawing is
  // narrow, and `direction` a direction button, drawn in the direction colour.
  let {
    control,
    x,
    y,
    r,
    label,
    glyph,
    turn = 0,
    small = false,
    direction = false
  }: {
    control: Control;
    x: number;
    y: number;
    r: number;
    label?: string;
    glyph?: GlyphName;
    turn?: number;
    small?: boolean;
    direction?: boolean;
  } = $props();

  const shape = $derived(glyph ?? glyphFor(label));
</script>

<g
  class="control round"
  class:small
  class:direction
  data-control={control}
  transform="translate({x} {y})"
>
  <g class="face">
    <circle class="socket" r={r + 3} />
    <circle class="cap" {r} />
    {#if shape}
      <g transform="rotate({turn})"><Glyph name={shape} size={Math.min(r * 0.95, 22)} /></g>
    {:else if label}
      <text class="label" font-size={Math.min(r * (label.length > 2 ? 0.55 : 0.8), 17)}
        >{label}</text
      >
    {/if}
  </g>
</g>
