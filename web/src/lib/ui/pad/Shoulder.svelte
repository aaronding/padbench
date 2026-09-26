<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import { cutRect } from './shapes';

  // A shoulder button: a flat bar along the top edge, tilted with the body. Thinner, it is a back
  // button's tab below a grip.
  let {
    control,
    x,
    y,
    width,
    height = 22,
    tilt = 0,
    label
  }: {
    control: Control;
    x: number;
    y: number;
    width: number;
    height?: number;
    tilt?: number;
    label?: string;
  } = $props();
</script>

<g class="control bar" data-control={control} transform="translate({x} {y}) rotate({tilt})">
  <path class="cap" d={cutRect(-width / 2, -height / 2, width, height, height > 18 ? 5 : 4)} />
  {#if label}
    <text class="label" font-size={height > 18 ? 12 : 10}>{label}</text>
  {/if}
</g>
