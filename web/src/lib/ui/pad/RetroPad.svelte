<script lang="ts">
  import type { Control, LabelSet } from '$lib/model/controls';
  import { RETRO_BODY } from './body';
  import Dpad from './Dpad.svelte';
  import { ATTACK_ROWS, FUNCTION_GLYPHS } from './layouts';
  import Round from './Round.svelte';
  import Shoulder from './Shoulder.svelte';

  // A retro six-button pad, as Saturn and Mega Drive-style pads such as 8BitDo's M30 are: a d-pad,
  // six face buttons in two rows, L and R on top, and no sticks. It prints its own letters,
  // whatever the label set, and maps them as the M30 does on Windows: X Y Z over A B C are a
  // fight stick's first three columns, and L and R its fourth, L1 and L2. Only the small buttons'
  // icons follow the label set.
  let { labels }: { labels: LabelSet } = $props();

  const glyphs = $derived(FUNCTION_GLYPHS[labels]);

  const LETTERS: Partial<Record<Control, string>> = {
    west: 'X',
    north: 'Y',
    right_shoulder: 'Z',
    south: 'A',
    east: 'B',
    right_trigger: 'C',
    left_shoulder: 'L',
    left_trigger: 'R'
  };

  // The six, from X, in the right lobe: each row rising a little to the right, A B C below and
  // slightly right of X Y Z.
  const ALONG = [56, -14];
  const DOWN = [12, 56];
  const face = ATTACK_ROWS.flatMap((row, r) =>
    row.slice(0, 3).map((control, c) => ({
      control,
      x: 380 + c * ALONG[0] + r * DOWN[0],
      y: 210 + c * ALONG[1] + r * DOWN[1]
    }))
  );
</script>

<path class="shadow" d={RETRO_BODY} transform="translate(0 7)" />
<path class="body" d={RETRO_BODY} />
<Shoulder control="left_shoulder" x={158} y={116} width={84} label={LETTERS.left_shoulder} />
<Shoulder control="left_trigger" x={442} y={116} width={84} label={LETTERS.left_trigger} />

<Dpad x={158} y={224} kind="cross" scale={1.2} />

{#each face as { control, x, y } (control)}
  <Round {control} {x} {y} r={21} label={LETTERS[control]} />
{/each}

<Round control="back" x={266} y={246} r={11} glyph={glyphs.back} small />
<Round control="start" x={334} y={246} r={11} glyph={glyphs.start} small />
<Round control="guide" x={300} y={184} r={13} glyph={glyphs.guide} small />
