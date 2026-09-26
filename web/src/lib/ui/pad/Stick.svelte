<script lang="ts">
  import { cutRect } from './shapes';

  // A thumbstick. The knob moves with --x and --y (-1 to 1) set on the element carrying
  // data-stick, and the gate ring lights while that element has the class `moved`. The knob is
  // also the stick's click, left_stick or right_stick, which lights the knob itself, unless
  // `click` is false, as on a fight pad, whose stick clicks are shoulder buttons. A `mini` stick
  // is a small second stick, like a GameCube pad's C-stick, and an `octagon` gate has the eight
  // notches some sticks guide the thumb with.
  let {
    control,
    stick,
    x,
    y,
    label,
    click = true,
    mini = false,
    octagon = false
  }: {
    control: 'left_stick' | 'right_stick';
    stick: 'left' | 'right';
    x: number;
    y: number;
    label?: string;
    click?: boolean;
    mini?: boolean;
    octagon?: boolean;
  } = $props();

  const size = $derived(
    mini ? { well: 34, gate: 30, cap: 21, dish: 15 } : { well: 46, gate: 41, cap: 29, dish: 21 }
  );
  // A regular octagon's corners are cut 2 − √2 of its half-width.
  const eight = (r: number) => cutRect(-r, -r, 2 * r, 2 * r, r * (2 - Math.SQRT2));
</script>

<g class="stick" class:mini data-stick={stick} transform="translate({x} {y})">
  {#if octagon}
    <path class="well" d={eight(size.well)} />
    <path class="gate" d={eight(size.gate)} />
  {:else}
    <circle class="well" r={size.well} />
    <circle class="gate" r={size.gate} />
  {/if}
  <g class={click ? 'control knob' : 'knob'} data-control={click ? control : undefined}>
    <circle class="cap" r={size.cap} />
    <circle class="dish" r={size.dish} />
    {#if click && label}
      <text class="label" font-size="11">{label}</text>
    {/if}
  </g>
</g>
