<script lang="ts">
  // A thumbstick. The knob moves with --x and --y (-1 to 1) set on the element carrying
  // data-stick, and the gate ring lights while that element has the class `moved`. The knob is
  // also the stick's click, left_stick or right_stick, which lights the knob itself.
  let {
    control,
    stick,
    x,
    y,
    label
  }: {
    control: 'left_stick' | 'right_stick';
    stick: 'left' | 'right';
    x: number;
    y: number;
    label?: string;
  } = $props();
</script>

<g class="stick" data-stick={stick} transform="translate({x} {y})">
  <circle class="well" r="46" />
  <circle class="gate" r="41" />
  <g class="control knob" data-control={control}>
    <circle class="cap" r="29" />
    <circle class="dish" r="21" />
    {#if label}
      <text class="label" font-size="11">{label}</text>
    {/if}
  </g>
</g>
