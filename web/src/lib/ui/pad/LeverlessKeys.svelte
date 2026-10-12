<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import AttackButtons, { LEVERLESS_BUTTONS } from './AttackButtons.svelte';
  import Case from './Case.svelte';
  import FunctionRow from './FunctionRow.svelte';
  import Key from './Key.svelte';

  // A leverless board with its directions on keyboard keys, laid out as arrow keys: up straight
  // above down, the cluster turned slightly clockwise to follow the left hand. Nothing a board
  // reports tells it apart from other leverless boards, so only the toggle on a leverless board's
  // drawing chooses it (LeverlessDirections.svelte).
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

<AttackButtons {labels} x={297} y={143} positions={LEVERLESS_BUTTONS} />

<FunctionRow {labels} x={300} y={62} {touchpad} />
