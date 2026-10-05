<script lang="ts">
  import { labelOf } from '$lib/model/controls';
  import { SHARED_LABELS } from '$lib/model/labels';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Motors from './Motors.svelte';
  import Round from './Round.svelte';
  import { mirror, smooth, whole, type Half } from './shapes';
  import ShouldersBehind from './ShouldersBehind.svelte';
  import Stick from './Stick.svelte';
  import type { XboxSkin } from './xbox';
  import { TRIGGER_MOTOR, XBOX_PADS } from './xbox-pads';

  // An Xbox One controller, an Xbox Wireless Controller of the Series X|S or an Elite Series 2,
  // drawn as itself from its entry in XBOX_PADS: the real pad's outline and parts, drawn in
  // outlines as the DualSense is, in the colours every drawing has. Its controls carry
  // data-control as every drawing's do. Its triggers and bumpers are drawn first, behind the body,
  // so only what stands above its top edge shows, each trigger filling from behind its bumper
  // (ShouldersBehind.svelte); an Elite's paddles are behind it too, below its grips. The face's
  // top edge, dipping under the guide button, and the edges of an Elite's rubber grips are lines
  // with no fill, clipped to the outline. Its motors show in its grips while Vibrate tests them,
  // and on its triggers while the motor test plays theirs (Motors.svelte).
  let { skin }: { skin: XboxSkin } = $props();

  const pad = $derived(XBOX_PADS[skin]);
  const clip = $props.id();
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf('xbox', control);

  const body = $derived(smooth(whole(pad.outline)));

  /** The right trigger's motor, which shows while the motor test plays it: on the trigger, beside
   * its label, above the bumper. */
  const triggerMotor = $derived({
    x: pad.triggerMotor[0],
    y: pad.triggerMotor[1],
    ...TRIGGER_MOTOR
  });

  /** The lines on the face: its top edge's dip as one line across the middle, and an Elite's
   * grips' edges, one on each side. */
  const lines = $derived([
    ...(pad.nose ? [smooth([...pad.nose.slice(1).map(mirror).reverse(), ...pad.nose], false)] : []),
    ...(pad.grip ? [pad.grip, pad.grip.map(mirror)].map((side: Half) => smooth(side, false)) : [])
  ]);

  /** An Elite's paddles, P1 and P2 on the right and P3 and P4 mirrored on the left. */
  const paddles = $derived.by(() => {
    if (!pad.paddles) return [];
    const { upper, lower } = pad.paddles;
    const left = (tab: typeof upper) => ({ x: 600 - tab.x, y: tab.y, tilt: -tab.tilt });
    return [
      { control: 'right_paddle1' as const, ...upper },
      { control: 'right_paddle2' as const, ...lower },
      { control: 'left_paddle1' as const, ...left(upper) },
      { control: 'left_paddle2' as const, ...left(lower) }
    ];
  });

  /** The marks round an Elite's d-pad, sixteen at even steps from straight up, the four on its
   * directions longer. */
  const ticks = $derived.by(() => {
    if (!pad.ticks) return undefined;
    const { inner, outer, long } = pad.ticks;
    const at = (r: number, a: number) =>
      `${(pad.dpad.x + r * Math.sin(a)).toFixed(1)} ${(pad.dpad.y - r * Math.cos(a)).toFixed(1)}`;
    return Array.from({ length: 16 }, (_, i) => {
      const a = (i * Math.PI) / 8;
      return `M ${at(inner, a)} L ${at(i % 4 === 0 ? long : outer, a)}`;
    }).join(' ');
  });

  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;
</script>

<!-- Behind the body, as on the pad: an Elite's paddles, then the triggers and the bumpers. -->
{#each paddles as tab (tab.control)}
  <g
    class="control bar"
    data-control={tab.control}
    transform="translate({tab.x} {tab.y}) rotate({tab.tilt})"
  >
    <rect class="cap" x="-17" y="-8" width="34" height="16" rx="8" />
    <text class="label" font-size="10">{SHARED_LABELS[tab.control]}</text>
  </g>
{/each}

<ShouldersBehind shoulder={pad.shoulder} trigger={pad.trigger} labels="xbox" />

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />

<clipPath id="{clip}-body"><path d={body} /></clipPath>
<g clip-path="url(#{clip}-body)">
  {#each lines as d (d)}
    <path class="seam" {d} />
  {/each}
</g>

<Motors x={pad.motor[0]} y={pad.motor[1]} triggers={triggerMotor} />

<!-- The One's round well, under its cross; an Elite's marks round its dish. -->
{#if pad.dpad.well}
  <circle class="well" cx={pad.dpad.x} cy={pad.dpad.y} r={pad.dpad.well} />
{/if}
{#if ticks}
  <path class="tick" d={ticks} />
{/if}

<!-- An Elite's profile lights, unlit, since padbench cannot read the profile, and its profile
     button, which no source reports, so it never lights. -->
{#if pad.profiles}
  {@const p = pad.profiles}
  {#each p.y as y (y)}
    <rect
      class="profile"
      x={p.x - p.width / 2}
      y={y - p.height / 2}
      width={p.width}
      height={p.height}
      rx={p.height / 2}
    />
  {/each}
{/if}
{#if pad.profile}
  {@const p = pad.profile}
  <rect
    class="socket"
    x={p.x - p.width / 2 - 2}
    y={p.y - p.height / 2 - 2}
    width={p.width + 4}
    height={p.height + 4}
    rx={p.height / 2 + 2}
  />
  <rect
    class="cap"
    x={p.x - p.width / 2}
    y={p.y - p.height / 2}
    width={p.width}
    height={p.height}
    rx={p.height / 2}
  />
{/if}

<Dpad x={pad.dpad.x} y={pad.dpad.y} kind={pad.dpad.kind} scale={pad.dpad.scale} />

{#each FACE as [control, dx, dy] (control)}
  <Round
    {control}
    x={pad.face.x + dx * pad.face.spread}
    y={pad.face.y + dy * pad.face.spread}
    r={pad.face.r}
    label={label(control)}
  />
{/each}

<Stick
  control="left_stick"
  stick="left"
  x={pad.sticks[0][0]}
  y={pad.sticks[0][1]}
  label={label('left_stick')}
/>
<Stick
  control="right_stick"
  stick="right"
  x={pad.sticks[1][0]}
  y={pad.sticks[1][1]}
  label={label('right_stick')}
/>

<Round control="back" x={600 - pad.start.x} y={pad.start.y} r={pad.start.r} glyph="view" small />
<Round control="start" x={pad.start.x} y={pad.start.y} r={pad.start.r} glyph="menu" small />

{#if pad.share}
  {@const share = pad.share}
  <g class="control slim small" data-control="misc1" transform="translate({share.x} {share.y})">
    <g class="face">
      <rect
        class="socket"
        x={-share.width / 2 - 2}
        y={-share.height / 2 - 2}
        width={share.width + 4}
        height={share.height + 4}
        rx={share.height / 2 + 2}
      />
      <rect
        class="cap"
        x={-share.width / 2}
        y={-share.height / 2}
        width={share.width}
        height={share.height}
        rx={share.height / 2}
      />
      <Glyph name="share" size={share.height * 0.8} />
    </g>
  </g>
{/if}

<Round control="guide" x={pad.guide.x} y={pad.guide.y} r={pad.guide.r} glyph="home" small />
