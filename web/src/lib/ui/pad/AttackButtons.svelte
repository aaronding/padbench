<script lang="ts" module>
  // Where each of the eight buttons sits, in the order of ATTACK_ROWS (top row, then bottom row,
  // from the left), relative to the first.
  export type Positions = readonly (readonly [number, number])[];

  // An arcade stick's: the top row curves with the fingers, and the bottom row sits a little to
  // the left of it, following the hand.
  export const ARCADE_BUTTONS: Positions = [
    [0, 22],
    [66, 2],
    [134, 0],
    [202, 8],
    [-8, 92],
    [58, 72],
    [126, 70],
    [194, 78]
  ];

  // A leverless board's, measured from the common all-button layout: closer together, with the
  // bottom row almost straight under the top.
  export const LEVERLESS_BUTTONS: Positions = [
    [0, 0],
    [56, -25.5],
    [117.5, -23.5],
    [178.5, -17.5],
    [-5.5, 60.5],
    [53.5, 37.5],
    [117.5, 37.5],
    [178.5, 48]
  ];
</script>

<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { ATTACK_ROWS } from './layouts';
  import Round from './Round.svelte';

  // The eight attack buttons, placed from the first (top left) at x and y.
  let {
    labels,
    x,
    y,
    positions
  }: { labels: LabelSet; x: number; y: number; positions: Positions } = $props();
</script>

<g transform="translate({x} {y})">
  {#each ATTACK_ROWS.flat() as control, i (control)}
    <Round
      {control}
      x={positions[i][0]}
      y={positions[i][1]}
      r={27}
      label={labelOf(labels, control)}
    />
  {/each}
</g>
