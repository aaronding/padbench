<script lang="ts">
  import type { Trigger } from '$lib/model/controls';

  // An analog trigger, drawn as a trapezoid narrowing away from the body. Its fill rises with --value (0 to 1) set on the control, and it takes the
  // pressed class past the threshold like any button.
  let {
    control,
    x,
    y,
    width,
    height,
    tilt = 0,
    label
  }: {
    control: Trigger;
    x: number;
    y: number;
    width: number;
    height: number;
    tilt?: number;
    label?: string;
  } = $props();

  const clip = $props.id();
  const shape = $derived(
    `M ${-width / 2} ${height / 2} L ${-width / 2 + 10} ${-height / 2} H ${width / 2 - 10} L ${width / 2} ${height / 2} Z`
  );
</script>

<g class="control trigger" data-control={control} transform="translate({x} {y}) rotate({tilt})">
  <clipPath id={clip}><path d={shape} /></clipPath>
  <path class="cap" d={shape} />
  <rect class="level" clip-path="url(#{clip})" x={-width / 2} y={-height / 2} {width} {height} />
  <path class="outline" d={shape} />
  {#if label}
    <text class="label" y={-height / 2 + 15} font-size="12">{label}</text>
  {/if}
</g>
