<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import AttackButtons, { LEVERLESS_BUTTONS } from './AttackButtons.svelte';
  import Case from './Case.svelte';
  import FunctionRow from './FunctionRow.svelte';
  import Readout from './Readout.svelte';
  import Round from './Round.svelte';

  // A leverless board, in the common all-button layout: left and down level under the ring and
  // middle fingers, right lower under the index finger, right beside the eight buttons, and a
  // larger up button below, between the hands, under the left thumb. The direction in numpad
  // notation sits below left and down.
  let { labels, touchpad = false }: { labels: LabelSet; touchpad?: boolean } = $props();

  const DIRECTIONS = [
    ['dpad_left', 124, 140, 270, 27],
    ['dpad_down', 184.5, 140, 180, 27],
    ['dpad_right', 239.5, 167, 90, 27],
    ['dpad_up', 273, 277, 0, 34]
  ] as const;
</script>

<Case />

{#each DIRECTIONS as [control, x, y, turn, r] (control)}
  <Round {control} {x} {y} {r} glyph="arrow" {turn} direction />
{/each}

<Readout x={154} y={212} />

<AttackButtons {labels} x={297} y={143} positions={LEVERLESS_BUTTONS} />

<FunctionRow {labels} x={300} y={62} {touchpad} />
