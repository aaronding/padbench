<script lang="ts">
  // A thumbstick. The knob moves with --x and --y (-1 to 1) set on the element carrying
  // data-stick, and the gate ring lights while that element has the class `moved`. The knob is
  // also the stick's click, left_stick or right_stick, which lights the knob itself, unless
  // `click` is false, as on a fight pad, whose stick clicks are shoulder buttons.
  let {
    control,
    stick,
    x,
    y,
    label,
    click = true
  }: {
    control: 'left_stick' | 'right_stick';
    stick: 'left' | 'right';
    x: number;
    y: number;
    label?: string;
    click?: boolean;
  } = $props();

  const size = { well: 46, gate: 41, cap: 29, dish: 21 };
</script>

<g class="stick" data-stick={stick} transform="translate({x} {y})">
  <circle class="well" r={size.well} />
  <circle class="gate" r={size.gate} />
  <g class={click ? 'control knob' : 'knob'} data-control={click ? control : undefined}>
    <circle class="cap" r={size.cap} />
    <circle class="dish" r={size.dish} />
    {#if click && label}
      <text class="label" font-size="11">{label}</text>
    {/if}
  </g>
</g>
