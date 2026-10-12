<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import AttackButtons, { LEVERLESS_BUTTONS } from './AttackButtons.svelte';
  import Case from './Case.svelte';
  import FunctionRow from './FunctionRow.svelte';
  import Key from './Key.svelte';
  import Readout from './Readout.svelte';

  // A leverless board with its directions on keyboard keys, laid out as arrow keys: up straight
  // above down, the cluster turned slightly clockwise to follow the left hand, and the direction
  // in numpad notation below it. Nothing a board reports tells it apart from other leverless
  // boards, so only the layout picker chooses it.
  let { labels, touchpad = false }: { labels: LabelSet; touchpad?: boolean } = $props();

  // Around the cluster's centre, before it turns.
  const KEYS = [
    ['dpad_up', 0, -29, 0],
    ['dpad_left', -58, 29, 270],
    ['dpad_down', 0, 29, 180],
    ['dpad_right', 58, 29, 90]
  ] as const;
</script>

<Case />

<g transform="translate(160 172) rotate(12)">
  {#each KEYS as [control, x, y, turn] (control)}
    <Key {control} {x} {y} {turn} />
  {/each}
</g>

<Readout x={148} y={268} />

<AttackButtons {labels} x={297} y={143} positions={LEVERLESS_BUTTONS} />

<FunctionRow {labels} x={300} y={62} {touchpad} />
