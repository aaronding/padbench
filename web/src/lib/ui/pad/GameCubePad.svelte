<script lang="ts">
  import { GRIP_MOTOR, padBody } from './body';
  import Dpad from './Dpad.svelte';
  import Motors from './Motors.svelte';
  import Round from './Round.svelte';
  import { sector } from './shapes';
  import Shoulder from './Shoulder.svelte';
  import Stick from './Stick.svelte';
  import Trigger from './Trigger.svelte';

  // A GameCube-style pad, in the neutral outline every pad shares: the control stick on an
  // octagonal gate at the top left, the d-pad below it, a small C-stick at the bottom right, a
  // big A with B, X and Y round it, Z on the right shoulder, analog L and R, and START in the
  // middle. The newer ones add ZL on the left shoulder and Home and Capture on the top edge. It
  // prints its own letters, whatever the label set, and maps them as SDL does, by position: A
  // south, B west, X east, Y north. Its sticks do not click.

  // Grips follow a pad's label set; this pad prints its own letters, so it keeps the middle ones.
  const BODY = padBody('middle');

  // A, and the two buttons curving round it: X to its right, Y over it.
  const A = { x: 452, y: 170 };
  const KIDNEYS = [
    { control: 'east', label: 'X', from: -40, to: 40 },
    { control: 'north', label: 'Y', from: -150, to: -85 }
  ] as const;

  // Where a label sits on a curving button: halfway round it, halfway across it.
  const labelAt = (from: number, to: number) => {
    const a = (((from + to) / 2) * Math.PI) / 180;
    return { x: 41 * Math.cos(a), y: 41 * Math.sin(a) };
  };
</script>

<Trigger control="left_trigger" x={150} y={28} width={84} height={46} tilt={-6} label="L" />
<Trigger control="right_trigger" x={450} y={28} width={84} height={46} tilt={6} label="R" />

<path class="shadow" d={BODY} transform="translate(0 7)" />
<path class="body" d={BODY} />
<Motors x={GRIP_MOTOR[0]} y={GRIP_MOTOR[1]} />
<Shoulder control="left_shoulder" x={150} y={60} width={96} tilt={-4} label="ZL" />
<Shoulder control="right_shoulder" x={450} y={60} width={96} tilt={4} label="Z" />

<Round control="misc1" x={280} y={102} r={9} glyph="capture" small />
<Round control="guide" x={320} y={102} r={9} glyph="home" small />

<Stick control="left_stick" stick="left" x={150} y={158} click={false} octagon />
<Dpad x={226} y={262} kind="cross" scale={0.7} />
<Stick control="right_stick" stick="right" x={374} y={262} click={false} mini />

<Round control="start" x={300} y={170} r={12} small />
<text class="label print" x="300" y="194" font-size="9">START</text>

<Round control="south" x={A.x} y={A.y} r={27} label="A" />
<Round control="west" x={402} y={210} r={15} label="B" />
{#each KIDNEYS as { control, label, from, to } (control)}
  {@const at = labelAt(from, to)}
  <g class="control kidney" data-control={control} transform="translate({A.x} {A.y})">
    <path class="socket" d={sector(28, 54, from - 4, to + 4)} />
    <path class="cap" d={sector(31, 51, from, to)} />
    <text class="label" x={at.x} y={at.y} font-size="14">{label}</text>
  </g>
{/each}
