<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import AttackButtons, { ARCADE_BUTTONS } from './AttackButtons.svelte';
  import Case from './Case.svelte';
  import FunctionRow from './FunctionRow.svelte';
  import Glyph from './Glyph.svelte';
  import { cutRect } from './shapes';

  // An arcade stick: a lever and eight buttons, with the small buttons along the top, a touchpad's
  // button among them where `touchpad` says the stick has one. The lever is the d-pad; its knob
  // moves with --x and --y set on it, and its ball's border lights while the element carrying
  // data-stick="dpad" has the class `moved`. Each side of the frame around the gate is a direction
  // and lights on its own, so a diagonal lights two sides, and left and right held together light
  // both. The ball shows the direction in numpad notation: the input code sets the text of its
  // element with data-readout="numpad" from numpad() in model/notation.ts.
  let { labels, touchpad = false }: { labels: LabelSet; touchpad?: boolean } = $props();

  const SIDES = [
    ['dpad_up', 0],
    ['dpad_right', 90],
    ['dpad_down', 180],
    ['dpad_left', 270]
  ] as const;

  // The top side, a short bar just outside the gate; the others are it, turned.
  const SIDE = 'M -30 -67 H 30 L 26 -59 H -26 Z';
</script>

<Case />

<g class="lever" data-stick="dpad" transform="translate(150 186)">
  {#each SIDES as [control, turn] (control)}
    <g class="control side" data-control={control} transform="rotate({turn})">
      <path class="cap" d={SIDE} />
      <g transform="translate(0 -62.5)"><Glyph name="arrow" size={9} /></g>
    </g>
  {/each}
  <path class="well" d={cutRect(-54, -54, 108, 108, 10)} />
  <path class="gate" d={cutRect(-47, -47, 94, 94, 8)} />
  <g class="knob direction">
    <circle class="shaft" r="8" />
    <circle class="ball" r="30" />
    <ellipse class="shine" cx="-15" cy="-15" rx="6" ry="4" transform="rotate(-45 -15 -15)" />
    <text class="label" data-readout="numpad" font-size="22">5</text>
  </g>
</g>

<AttackButtons {labels} x={302} y={150} positions={ARCADE_BUTTONS} />

<!-- The small buttons end where they do with or without the touchpad's. -->
<FunctionRow {labels} x={touchpad ? 442 : 464} y={62} {touchpad} />
