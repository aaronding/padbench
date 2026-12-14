<script lang="ts">
  import { labelOf, type Control } from '$lib/model/controls';
  import { familyWord } from '$lib/model/labels';
  import Dpad from './Dpad.svelte';
  import Glyph, { type GlyphName } from './Glyph.svelte';
  import Motors from './Motors.svelte';
  import Round from './Round.svelte';
  import { mirror, smooth, whole } from './shapes';
  import ShouldersBehind from './ShouldersBehind.svelte';
  import { STEAM_PAD as pad } from './steam-pad';
  import Stick from './Stick.svelte';

  // Valve's Steam Controller, drawn as itself from STEAM_PAD: the real pad's outline and parts,
  // drawn in outlines as the DualSense is, in the colours every drawing has. Its controls carry
  // data-control as every drawing's do, its trackpads' clicks among them, the left `touchpad` and
  // the right `misc2`, as SDL names them, and its labels are Xbox's, with the words the Steam
  // family prints where Xbox's have others or none: L4, L5, R4 and R5 on its back buttons. Its
  // triggers and bumpers are drawn first, behind the body, so only what stands above its top edge
  // shows, each trigger filling from behind its bumper (ShouldersBehind.svelte); its back buttons
  // are behind it too, below its grips. The edge of the tray its trackpads lie in is a line with
  // no fill. Its status light is drawn unlit, since padbench cannot read it, and its motors show
  // in its grips while Vibrate tests them (Motors.svelte). Its touch sensors light while touched:
  // each stick's top, its dish, and each grip, from below its trackpad to its tip.

  const clip = $props.id();
  /** A control's label: the word the Steam family prints on it, or Xbox's. */
  const label = (control: Control) =>
    familyWord(control, { labels: 'xbox', printed: 'steam' }) ?? labelOf('xbox', control);

  const body = smooth(whole(pad.outline));

  /** The tray's edge, as one line from where it fades out on the left grip to the right. */
  const tray = smooth([...pad.tray.slice(1).map(mirror).reverse(), ...pad.tray], false);

  /** The trackpads, the left mirroring the right, each a click as SDL names it. */
  const { trackpad } = pad;
  const trackpads = [
    { control: 'touchpad' as const, x: 600 - trackpad.x, tilt: -trackpad.tilt },
    { control: 'misc2' as const, x: trackpad.x, tilt: trackpad.tilt }
  ];

  /** The back buttons, R4 and R5 on the right and L4 and L5 mirrored on the left. */
  const { upper, lower } = pad.paddles;
  const left = (tab: typeof upper) => ({ x: 600 - tab.x, y: tab.y, tilt: -tab.tilt });
  const paddles = [
    { control: 'right_paddle1' as const, ...upper },
    { control: 'right_paddle2' as const, ...lower },
    { control: 'left_paddle1' as const, ...left(upper) },
    { control: 'left_paddle2' as const, ...left(lower) }
  ];

  /** The small buttons that are pills: View and Menu at the top, and Quick Access between the
   * trackpads, whose dots stand as far apart as on the pad. */
  const pills: {
    control: Control;
    x: number;
    y: number;
    width: number;
    height: number;
    glyph: GlyphName;
    size: number;
  }[] = [
    { control: 'back', ...pad.start, x: 600 - pad.start.x, glyph: 'view', size: 11 },
    { control: 'start', ...pad.start, glyph: 'menu', size: 11 },
    { control: 'misc1', ...pad.quick, glyph: 'more', size: 26 }
  ];

  /** The grips' touch sensors, the left's first, mirroring the right's. */
  const GRIPS = ['left_grip', 'right_grip'] as const;

  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;
</script>

<!-- Behind the body, as on the pad: the back buttons, then the triggers and the bumpers. -->
{#each paddles as tab (tab.control)}
  <g
    class="control bar"
    data-control={tab.control}
    transform="translate({tab.x} {tab.y}) rotate({tab.tilt})"
  >
    <rect class="cap" x="-17" y="-8" width="34" height="16" rx="8" />
    <text class="label" font-size="10">{label(tab.control)}</text>
  </g>
{/each}

<ShouldersBehind shoulder={pad.shoulder} trigger={pad.trigger} labels="xbox" />

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />

<clipPath id="{clip}-body"><path d={body} /></clipPath>
<g clip-path="url(#{clip}-body)">
  {#each GRIPS as sensor, side (sensor)}
    <ellipse
      class="sensor"
      data-capsense={sensor}
      cx={side ? pad.grip.x : 600 - pad.grip.x}
      cy={pad.grip.y}
      rx={pad.grip.rx}
      ry={pad.grip.ry}
    />
  {/each}
  <path class="seam" d={tray} />
</g>

<Motors x={pad.motor[0]} y={pad.motor[1]} coil />

<!-- The trackpads, each in the gap round it, which clicks as a button does. -->
{#each trackpads as { control, x, tilt } (control)}
  {@const half = trackpad.side / 2}
  <g class="control trackpad" data-control={control} transform="translate({x} {trackpad.y})">
    <rect
      class="socket"
      x={-half - 3}
      y={-half - 3}
      width={trackpad.side + 6}
      height={trackpad.side + 6}
      rx={trackpad.radius + 3}
      transform="rotate({tilt})"
    />
    <rect
      class="cap"
      x={-half}
      y={-half}
      width={trackpad.side}
      height={trackpad.side}
      rx={trackpad.radius}
      transform="rotate({tilt})"
    />
  </g>
{/each}
<!-- The finger on each trackpad, placed by the input code from its contact's position, as on every
     drawing with a touch surface (see Pad.svelte): left first, as the pad declares its surfaces,
     each group turned as its trackpad is, so its box is the trackpad's own square, and named for
     the click whose cap outlines it, which keeps the finger inside its rounded corners. Hidden
     until a finger lands. -->
{#each trackpads as { control, x, tilt } (control)}
  {@const half = trackpad.side / 2}
  <g
    class="fingers"
    data-fingers={control}
    transform="translate({x} {trackpad.y}) rotate({tilt})"
    data-x={-half}
    data-y={-half}
    data-width={trackpad.side}
    data-height={trackpad.side}
    data-narrow="0"
    data-radius={trackpad.radius}
  >
    <g class="finger" data-finger="0" visibility="hidden">
      <polyline class="trail" points="" />
      <circle class="tip" r="7" />
    </g>
  </g>
{/each}

<Dpad x={pad.dpad.x} y={pad.dpad.y} kind="cross" scale={pad.dpad.scale} />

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
  sensor="left_stick"
/>
<Stick
  control="right_stick"
  stick="right"
  x={pad.sticks[1][0]}
  y={pad.sticks[1][1]}
  label={label('right_stick')}
  sensor="right_stick"
/>

{#each pills as p (p.control)}
  <g class="control slim small" data-control={p.control} transform="translate({p.x} {p.y})">
    <g class="face">
      <rect
        class="socket"
        x={-p.width / 2 - 2}
        y={-p.height / 2 - 2}
        width={p.width + 4}
        height={p.height + 4}
        rx={p.height / 2 + 2}
      />
      <rect
        class="cap"
        x={-p.width / 2}
        y={-p.height / 2}
        width={p.width}
        height={p.height}
        rx={p.height / 2}
      />
      <Glyph name={p.glyph} size={p.size} />
    </g>
  </g>
{/each}

<!-- The status light, unlit, since padbench cannot read it. -->
<circle class="lamp" cx={pad.light.x} cy={pad.light.y} r={pad.light.r} />

<Round control="guide" x={pad.guide.x} y={pad.guide.y} r={pad.guide.r} glyph="home" small />
