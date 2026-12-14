<script lang="ts">
  import type { CapSenseId } from '$lib/input/contract';

  // A thumbstick. The knob moves with --x and --y (-1 to 1) set on it, and the gate ring lights
  // while the element carrying data-stick has the class `moved`. The knob is also the stick's
  // click, left_stick or right_stick, which lights the knob itself, unless `click` is false, as on
  // a fight pad, whose stick clicks are shoulder buttons. On a pad with a touch sensor in its top,
  // as the Steam Controller has, `sensor` names it, and the dish lights while it is touched.
  let {
    control,
    stick,
    x,
    y,
    label,
    click = true,
    sensor
  }: {
    control: 'left_stick' | 'right_stick';
    stick: 'left' | 'right';
    x: number;
    y: number;
    label?: string;
    click?: boolean;
    sensor?: CapSenseId;
  } = $props();

  const size = { well: 46, gate: 41, cap: 29, dish: 21 };
</script>

<g class="stick" data-stick={stick} transform="translate({x} {y})">
  <circle class="well" r={size.well} />
  <circle class="gate" r={size.gate} />
  <g class={click ? 'control knob' : 'knob'} data-control={click ? control : undefined}>
    <circle class="cap" r={size.cap} />
    <circle class="dish" r={size.dish} data-capsense={sensor} />
    {#if click && label}
      <text class="label" font-size="11">{label}</text>
    {/if}
  </g>
</g>
