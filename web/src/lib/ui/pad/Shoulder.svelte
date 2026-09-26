<script lang="ts">
  import type { Control } from '$lib/model/controls';
  import { cutRect } from './shapes';

  // A shoulder button: a flat bar along the top edge, tilted with the body.
  let {
    control,
    x,
    y,
    width,
    tilt = 0,
    label
  }: {
    control: Control;
    x: number;
    y: number;
    width: number;
    tilt?: number;
    label?: string;
  } = $props();
</script>

<g class="control bar" data-control={control} transform="translate({x} {y}) rotate({tilt})">
  <path class="cap" d={cutRect(-width / 2, -11, width, 22, 5)} />
  {#if label}
    <text class="label" font-size="12">{label}</text>
  {/if}
</g>
