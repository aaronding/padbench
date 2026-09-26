<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import Glyph from './Glyph.svelte';
  import { cutRect } from './shapes';

  // A keyboard key, as on boards that put the directions on keyboard switches: a square cap
  // with its top face set in from the edge. `turn` rotates its arrow.
  let {
    control,
    x,
    y,
    size = 52,
    turn = 0
  }: { control: Control; x: number; y: number; size?: number; turn?: number } = $props();
</script>

<g class="control key direction" data-control={control} transform="translate({x} {y})">
  <path class="socket" d={cutRect(-size / 2 - 3, -size / 2 - 3, size + 6, size + 6, 8)} />
  <path class="cap" d={cutRect(-size / 2, -size / 2, size, size, 7)} />
  <path class="dish" d={cutRect(-size / 2 + 7, -size / 2 + 5, size - 14, size - 16, 4)} />
  <g transform="translate(0 -3) rotate({turn})"><Glyph name="arrow" size={17} /></g>
</g>
