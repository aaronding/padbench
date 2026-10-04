<script lang="ts">
  import { labelOf } from '$lib/model/controls';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Motors from './Motors.svelte';
  import Round from './Round.svelte';
  import { mirror, smooth, whole } from './shapes';
  import { SONY_PADS, triggerFill, type SonySkin, type Touchpad } from './sony';
  import Stick from './Stick.svelte';

  // A DualSense or a DualShock 4, drawn as itself from its entry in SONY_PADS: the real pad's
  // outline and parts, in the colours every drawing has. Its controls carry data-control as every
  // drawing's do, and its triggers fill with --value. Its triggers and shoulders are drawn first,
  // behind the body, so only what stands above its top edge shows, as on the pad; and since a
  // trigger stands behind its shoulder too, its fill rises from behind the shoulder, in the
  // shoulder's shape, so all of the trigger that shows fills from the first pull. The light bar
  // and the player lights are drawn as padbench set them, and unlit until it does: the light
  // bar's colour comes from PadDrawing, and each player light set is lit (`on`). While the light
  // test counts the player lights, `lens` shows them four times larger over the touchpad, its
  // point marking their row, since they are too small to read at a glance. Its motors show in its
  // grips while Vibrate tests them (Motors.svelte).
  let {
    skin,
    players = 0,
    lens = false
  }: { skin: SonySkin; players?: number; lens?: boolean } = $props();

  const pad = $derived(SONY_PADS[skin]);
  const clip = $props.id();
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf('playstation', control);

  const body = $derived(smooth(whole(pad.outline)));

  /** A part on the right, as the table gives it, and its mirror on the left. */
  const both = (points: readonly (readonly [number, number])[]) => [points, points.map(mirror)];

  /** The seams where the shell's parts meet, open lines on both sides. */
  const seams = $derived(pad.seam ? both(pad.seam).map((points) => smooth(points, false)) : []);

  /** The two of a part, right as the table gives it and left mirrored, with their controls. */
  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: readonly (readonly [number, number])[]) =>
        side === 'left' ? points.map(mirror) : points;
      const shoulder = smooth(flip(pad.shoulder.outline));
      const fill = triggerFill(pad);
      return {
        side,
        trigger: {
          control: `${side}_trigger` as const,
          d: smooth(flip(pad.trigger.outline)),
          fill: {
            ...fill,
            shoulder,
            x: side === 'left' ? 600 - fill.x - fill.width : fill.x
          },
          label: flip([pad.trigger.label])[0]
        },
        shoulder: {
          control: `${side}_shoulder` as const,
          d: shoulder,
          label: flip([pad.shoulder.label])[0]
        }
      };
    })
  );

  /** The light bar's strips: one along each side of the touchpad, turning round its lower
   * corner, or one along the top edge. */
  const light = $derived(
    'side' in pad.light
      ? both(pad.light.side).map((points) => smooth(points, false))
      : [`M ${pad.light.top[0].join(' ')} H ${pad.light.top[1][0]}`]
  );

  /** A touchpad, or its bezel: its top a curve that rises to its middle, its sides narrowing
   * towards the bottom, and rounded corners. */
  function shape({ x, y, width, height, narrow, radius: r, foot = r, crown = 0 }: Touchpad) {
    const [middle, right, top, bottom] = [x + width / 2, x + width, y + crown, y + height];
    return (
      `M ${x + r} ${top} Q ${middle} ${y - crown} ${right - r} ${top} ` +
      `Q ${right} ${top} ${right} ${top + r} ` +
      `L ${right - narrow} ${bottom - foot} ` +
      `Q ${right - narrow} ${bottom} ${right - narrow - foot} ${bottom} ` +
      `H ${x + narrow + foot} Q ${x + narrow} ${bottom} ${x + narrow} ${bottom - foot} ` +
      `L ${x} ${top + r} Q ${x} ${top} ${x + r} ${top} Z`
    );
  }

  const holes = $derived(
    pad.speaker.rows.flatMap((count, row) =>
      Array.from({ length: count }, (_, i) => ({
        x: 300 + (i - (count - 1) / 2) * pad.speaker.across,
        y: pad.speaker.y + row * pad.speaker.down
      }))
    )
  );

  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;

  /** How much larger the lens shows the player lights. */
  const ZOOM = 4;

  /** The lens over the touchpad's lower half: a box cut at its corners, with a point under its
   * middle that marks the row of lights, and the five lights in it at ZOOM times their size. */
  const magnified = $derived.by(() => {
    const p = pad.players;
    if (!p) return undefined;
    const [spacing, width, height] = [p.spacing * ZOOM, p.width * ZOOM, p.height * ZOOM];
    const [half, high, cut] = [2 * spacing + width / 2 + 12, height / 2 + 10, 6];
    const [left, right, middle] = [300 - half, 300 + half, p.y - 44];
    const [top, bottom, tip] = [middle - high, middle + high, p.y - p.height / 2 - 4];
    return {
      d:
        `M ${left + cut} ${top} H ${right - cut} L ${right} ${top + cut} V ${bottom - cut} ` +
        `L ${right - cut} ${bottom} H 310 L 300 ${tip} L 290 ${bottom} H ${left + cut} ` +
        `L ${left} ${bottom - cut} V ${top + cut} Z`,
      lights: [0, 1, 2, 3, 4].map((i) => ({
        i,
        x: 300 + (i - 2) * spacing - width / 2,
        y: middle - height / 2
      })),
      width,
      height
    };
  });

  /** Create or Share on the left, Options on the right, leaning with the touchpad's edges, and on
   * a DualSense their icons printed above them. */
  const small = $derived([
    { control: 'back' as const, ...pad.start, x: 600 - pad.start.x, tilt: -pad.start.tilt },
    { control: 'start' as const, ...pad.start }
  ]);
</script>

<!-- Behind the body, as on the pad: the triggers, then the shoulder buttons in front of them. -->
{#each sides as { side, trigger } (side)}
  <g class="control trigger" data-control={trigger.control}>
    <clipPath id="{clip}-{side}"><path d={trigger.d} /></clipPath>
    <path class="cap" d={trigger.d} />
    <g clip-path="url(#{clip}-{side})">
      <g class="rise" style:--reach={trigger.fill.reach}>
        <path d={trigger.fill.shoulder} />
        <rect
          x={trigger.fill.x}
          y={trigger.fill.y}
          width={trigger.fill.width}
          height={trigger.fill.reach}
        />
      </g>
    </g>
    <path class="outline" d={trigger.d} />
    <text class="label" x={trigger.label[0]} y={trigger.label[1]} font-size="12"
      >{label(trigger.control)}</text
    >
  </g>
{/each}

{#each sides as { side, shoulder } (side)}
  <g class="control bar" data-control={shoulder.control}>
    <path class="cap" d={shoulder.d} />
    <text class="label" x={shoulder.label[0]} y={shoulder.label[1]} font-size="12"
      >{label(shoulder.control)}</text
    >
  </g>
{/each}

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />

{#each seams as d (d)}
  <path class="seam" {d} />
{/each}

<Motors x={pad.motor.x} y={pad.motor.y} coil={pad.motor.coil} />

{#if pad.bezel}
  <path class="bezel" d={shape(pad.bezel)} />
{/if}

<!-- As padbench set it, or unlit: no pad says what its lights show. -->
{#each light as d (d)}
  <path class="light" data-light {d} />
{/each}

<g class="control touchpad" data-control="touchpad">
  <path class="cap" d={shape(pad.touchpad)} />
</g>
<!-- The fingers on the touchpad, placed by the input code from each contact's position, as on
     every drawing with a touchpad (see Pad.svelte): its sides narrow between its corners, which
     keep the fingers inside them. -->
<g
  class="fingers"
  data-fingers
  data-x={pad.touchpad.x}
  data-y={pad.touchpad.y}
  data-width={pad.touchpad.width}
  data-height={pad.touchpad.height}
  data-narrow={pad.touchpad.narrow}
  data-crown={pad.touchpad.crown}
  data-radius={pad.touchpad.radius}
  data-foot={pad.touchpad.foot ?? pad.touchpad.radius}
>
  {#each [0, 1] as finger (finger)}
    <g class="finger" data-finger={finger} visibility="hidden">
      <polyline class="trail" points="" />
      <circle class="tip" r="7" />
    </g>
  {/each}
</g>

<!-- On the bezel's lip, under the touchpad's lower edge. -->
{#if pad.players}
  {@const p = pad.players}
  {#each [0, 1, 2, 3, 4] as i (i)}
    <rect
      class="player"
      class:on={((players >> i) & 1) === 1}
      data-player={i}
      x={300 + (i - 2) * p.spacing - p.width / 2}
      y={p.y - p.height / 2}
      width={p.width}
      height={p.height}
      rx={p.height / 2}
    />
  {/each}
{/if}

<!-- Over the touchpad, while the light test counts the player lights. -->
{#if lens && magnified}
  <g class="lens" data-lens>
    <path class="shadow" d={magnified.d} transform="translate(0 4)" />
    <path class="frame" d={magnified.d} />
    {#each magnified.lights as light (light.i)}
      <rect
        class="player"
        class:on={((players >> light.i) & 1) === 1}
        data-lens-player={light.i}
        x={light.x}
        y={light.y}
        width={magnified.width}
        height={magnified.height}
        rx={magnified.height / 2}
      />
    {/each}
  </g>
{/if}

{#each holes as hole (`${hole.x} ${hole.y}`)}
  <circle class="hole" cx={hole.x} cy={hole.y} r={pad.speaker.r} />
{/each}

<!-- A DualShock 4's wells, under Share and Options, which reach over their rims when they grow
     on a phone. -->
{#if pad.dpad.well}
  <circle class="well" cx={pad.dpad.x} cy={pad.dpad.y} r={pad.dpad.well} />
{/if}
{#if pad.face.well}
  <circle class="well" cx={pad.face.x} cy={pad.face.y} r={pad.face.well} />
{/if}

{#each small as button (button.control)}
  <g
    class="control slim small"
    data-control={button.control}
    transform="translate({button.x} {button.y}) rotate({button.tilt})"
  >
    <g class="face">
      <rect
        class="socket"
        x={-button.width / 2 - 2}
        y={-button.height / 2 - 2}
        width={button.width + 4}
        height={button.height + 4}
        rx={button.width / 2 + 2}
      />
      <rect
        class="cap"
        x={-button.width / 2}
        y={-button.height / 2}
        width={button.width}
        height={button.height}
        rx={button.width / 2}
      />
    </g>
  </g>
  {#if pad.printed}
    <!-- Above the button, along the way it leans, as the DualSense prints them. -->
    {@const away = button.height / 2 + 12}
    {@const angle = (button.tilt * Math.PI) / 180}
    <g
      class="print"
      transform="translate({button.x + Math.sin(angle) * away} {button.y - Math.cos(angle) * away})"
    >
      <Glyph name={button.control === 'back' ? 'create' : 'menu'} size={13} />
    </g>
  {/if}
{/each}

<Dpad x={pad.dpad.x} y={pad.dpad.y} kind="split" scale={pad.dpad.scale} />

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

<Round control="guide" x={pad.guide.x} y={pad.guide.y} r={pad.guide.r} small />

{#if pad.mute}
  {@const mute = pad.mute}
  <g class="control slim small" data-control="misc1" transform="translate({mute.x} {mute.y})">
    <g class="face">
      <rect
        class="socket"
        x={-mute.width / 2 - 2}
        y={-mute.height / 2 - 2}
        width={mute.width + 4}
        height={mute.height + 4}
        rx={mute.height / 2 + 2}
      />
      <rect
        class="cap"
        x={-mute.width / 2}
        y={-mute.height / 2}
        width={mute.width}
        height={mute.height}
        rx={mute.height / 2}
      />
    </g>
  </g>
{/if}
