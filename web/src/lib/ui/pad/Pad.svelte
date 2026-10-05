<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { SHARED_LABELS } from '$lib/model/labels';
  import { GRIP_MOTOR, GRIPS, padBody } from './body';
  import Dpad from './Dpad.svelte';
  import { ATTACK_ROWS, FUNCTION_GLYPHS, type Paddle } from './layouts';
  import Motors from './Motors.svelte';
  import type { Pad } from './pads';
  import Readout from './Readout.svelte';
  import Round from './Round.svelte';
  import { cutRect } from './shapes';
  import Shoulder from './Shoulder.svelte';
  import SlimButton from './SlimButton.svelte';
  import Stick from './Stick.svelte';
  import Trigger from './Trigger.svelte';

  // A pad or a fight pad, drawn from its entry in PADS or FIGHT_PADS. A fight pad has no right
  // stick. Its left shoulder holds the stick clicks, L3 in front and R3 behind, and its right
  // shoulder L1 and L2, so the right hand has all eight of a fight stick's buttons: R1 and R2 are
  // among the six face buttons. HORI's and Razer's fight pads have them so.
  //
  // Back buttons and paddles show only when the device has them, as tabs below the grips along
  // their inner edge, the upper (paddle1) above the lower (paddle2), labelled P1 to P4 as the Elite
  // prints them.
  let {
    pad,
    labels,
    paddles = []
  }: { pad: Pad; labels: LabelSet; paddles?: readonly Paddle[] } = $props();

  const body = $derived(padBody(pad.grips));

  // A tab sits a fraction `t` of the way along a stretch of the right grip's inner edge, just
  // outside it and turned with it; the left grip's tabs mirror the right's.
  function tab(from: readonly number[], to: readonly number[], t: number) {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dy);
    return {
      x: from[0] + t * dx - (13 * dy) / length,
      y: from[1] + t * dy + (13 * dx) / length,
      tilt: (Math.atan2(dy, dx) * 180) / Math.PI
    };
  }
  const tabs = $derived.by(() => {
    // The grip's inner edge, from its tip up to where it meets the middle.
    const [, tip, bend, top] = GRIPS[pad.grips];
    const upper = tab(top, bend, 0.45);
    const lower = tab(bend, tip, 0.4);
    const mirror = (t: typeof upper) => ({ x: 600 - t.x, y: t.y, tilt: -t.tilt });
    return {
      right_paddle1: upper,
      right_paddle2: lower,
      left_paddle1: mirror(upper),
      left_paddle2: mirror(lower)
    } satisfies Record<Paddle, typeof upper>;
  });

  const glyphs = $derived(FUNCTION_GLYPHS[labels]);
  /** Back and start lean with the touchpad's edges beside them, which narrow towards the bottom:
   * back's top leans left and start's right, in degrees clockwise. */
  const lean = $derived.by(() => {
    const t = pad.touchpad;
    const edge = t ? (Math.atan2(t.narrow, t.height) * 180) / Math.PI : 0;
    return { back: -edge, start: edge, guide: 0, misc1: 0 };
  });
  const fight = $derived(pad.rightStick === undefined);

  // Each shoulder's front button, and the one behind it where a trigger would be.
  const shoulders = $derived(
    fight
      ? ({ left: ['left_stick', 'right_stick'], right: ['left_shoulder', 'left_trigger'] } as const)
      : ({
          left: ['left_shoulder', 'left_trigger'],
          right: ['right_shoulder', 'right_trigger']
        } as const)
  );

  const DIAMOND = [
    ['north', 0, -40],
    ['west', -40, 0],
    ['east', 40, 0],
    ['south', 0, 40]
  ] as const;

  // A fight pad's six: the first three columns of an arcade stick's eight, each row rising to
  // the right, the second row below and a little right of the first.
  const ALONG = [48, -30];
  const DOWN = [38, 45];

  const face = $derived(
    pad.face.kind === 'diamond'
      ? DIAMOND.map(([control, dx, dy]) => ({
          control,
          x: pad.face.x + dx,
          y: pad.face.y + dy
        }))
      : ATTACK_ROWS.flatMap((row, r) =>
          row.slice(0, 3).map((control, c) => ({
            control,
            x: pad.face.x + c * ALONG[0] + r * DOWN[0],
            y: pad.face.y + c * ALONG[1] + r * DOWN[1]
          }))
        )
  );
</script>

<Trigger
  control={shoulders.left[1]}
  x={150}
  y={28}
  width={84}
  height={46}
  tilt={-6}
  label={labelOf(labels, shoulders.left[1])}
/>
<Trigger
  control={shoulders.right[1]}
  x={450}
  y={28}
  width={84}
  height={46}
  tilt={6}
  label={labelOf(labels, shoulders.right[1])}
/>

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />
<!-- The trigger motors show only while the motor test plays one, which it does only on an Xbox
     pad's. -->
<Motors x={GRIP_MOTOR[0]} y={GRIP_MOTOR[1]} triggers={{ x: 450, y: 34, tilt: 6 }} />
<Shoulder
  control={shoulders.left[0]}
  x={146}
  y={60}
  width={128}
  tilt={-4}
  label={labelOf(labels, shoulders.left[0])}
/>
<Shoulder
  control={shoulders.right[0]}
  x={454}
  y={60}
  width={128}
  tilt={4}
  label={labelOf(labels, shoulders.right[0])}
/>

{#if pad.touchpad}
  {@const t = pad.touchpad}
  <g class="control touchpad" data-control="touchpad">
    <path class="cap" d={cutRect(t.x, t.y, t.width, t.height, 9, t.narrow)} />
  </g>
  <!-- The fingers on the touchpad, placed by the input code from each contact's position: the
       touchpad's box, and how far it narrows towards the bottom, are on the group. Each finger
       trails where it just was, so a swipe reads as a swipe. Hidden until a finger lands. -->
  <g
    class="fingers"
    data-fingers
    data-x={t.x}
    data-y={t.y}
    data-width={t.width}
    data-height={t.height}
    data-narrow={t.narrow}
  >
    {#each [0, 1] as finger (finger)}
      <g class="finger" data-finger={finger} visibility="hidden">
        <polyline class="trail" points="" />
        <circle class="tip" r="7" />
      </g>
    {/each}
  </g>
{/if}

<Stick
  control="left_stick"
  stick="left"
  x={pad.leftStick.x}
  y={pad.leftStick.y}
  label={labelOf(labels, 'left_stick')}
  click={!fight}
/>
<Dpad x={pad.dpad.x} y={pad.dpad.y} kind={pad.dpad.kind} />
{#if pad.rightStick}
  <Stick
    control="right_stick"
    stick="right"
    x={pad.rightStick.x}
    y={pad.rightStick.y}
    label={labelOf(labels, 'right_stick')}
  />
{/if}

{#each face as { control, x, y } (control)}
  <Round {control} {x} {y} r={19} label={labelOf(labels, control)} />
{/each}

{#each ['back', 'start', 'guide', 'misc1'] as const as control (control)}
  {@const b = pad[control]}
  {#if 'r' in b}
    <Round {control} x={b.x} y={b.y} r={b.r} glyph={glyphs[control]} small />
  {:else}
    <SlimButton
      {control}
      x={b.x}
      y={b.y}
      width={b.width}
      height={b.height}
      glyph={b.icon ? glyphs[control] : undefined}
      print={b.print ? glyphs[control] : undefined}
      turn={lean[control]}
    />
  {/if}
{/each}

{#if pad.readout}
  <Readout x={pad.readout.x} y={pad.readout.y} />
{/if}

{#each paddles as control (control)}
  {@const at = tabs[control]}
  <Shoulder
    {control}
    x={at.x}
    y={at.y}
    width={34}
    height={16}
    tilt={at.tilt}
    label={SHARED_LABELS[control]}
  />
{/each}
