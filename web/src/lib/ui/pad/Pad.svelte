<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { PAD_BODY } from './body';
  import Dpad from './Dpad.svelte';
  import { FUNCTION_GLYPHS } from './layouts';
  import { PADS } from './pads';
  import Round from './Round.svelte';
  import { cutRect } from './shapes';
  import Shoulder from './Shoulder.svelte';
  import SlimButton from './SlimButton.svelte';
  import Stick from './Stick.svelte';
  import Trigger from './Trigger.svelte';

  // A pad, drawn for its label set from PADS.
  let { labels }: { labels: LabelSet } = $props();

  const pad = $derived(PADS[labels]);
  const glyphs = $derived(FUNCTION_GLYPHS[labels]);
  const FACE = [
    ['north', 0, -40],
    ['west', -40, 0],
    ['east', 40, 0],
    ['south', 0, 40]
  ] as const;
</script>

<Trigger
  control="left_trigger"
  x={150}
  y={28}
  width={84}
  height={46}
  tilt={-6}
  label={labelOf(labels, 'left_trigger')}
/>
<Trigger
  control="right_trigger"
  x={450}
  y={28}
  width={84}
  height={46}
  tilt={6}
  label={labelOf(labels, 'right_trigger')}
/>

<path class="shadow" d={PAD_BODY} transform="translate(0 7)" />
<path class="body" d={PAD_BODY} />
<Shoulder
  control="left_shoulder"
  x={146}
  y={60}
  width={128}
  tilt={-4}
  label={labelOf(labels, 'left_shoulder')}
/>
<Shoulder
  control="right_shoulder"
  x={454}
  y={60}
  width={128}
  tilt={4}
  label={labelOf(labels, 'right_shoulder')}
/>

{#if pad.touchpad}
  {@const t = pad.touchpad}
  <g class="control touchpad" data-control="touchpad">
    <path class="cap" d={cutRect(t.x, t.y, t.width, t.height, 9, t.narrow)} />
  </g>
{/if}

<Stick
  control="left_stick"
  stick="left"
  x={pad.leftStick.x}
  y={pad.leftStick.y}
  label={labelOf(labels, 'left_stick')}
/>
<Dpad x={pad.dpad.x} y={pad.dpad.y} kind={pad.dpad.kind} />
<Stick
  control="right_stick"
  stick="right"
  x={pad.rightStick.x}
  y={pad.rightStick.y}
  label={labelOf(labels, 'right_stick')}
/>

{#each FACE as [control, dx, dy] (control)}
  <Round
    {control}
    x={pad.face.x + dx}
    y={pad.face.y + dy}
    r={19}
    label={labelOf(labels, control)}
  />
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
    />
  {/if}
{/each}
