<script lang="ts">
  import { labelOf } from '$lib/model/controls';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Round from './Round.svelte';
  import { smooth } from './shapes';
  import { mirror, SONY_PADS, whole, type Skin } from './sony';
  import Stick from './Stick.svelte';

  // A DualSense or a DualShock 4, drawn as itself from its entry in SONY_PADS: the real pad's
  // outline, parts and colours, whose colours the drawing's styles give by its skin. Its controls
  // carry data-control as every drawing's do, and its triggers fill with --value. The light bar
  // and the player lights are drawn as padbench set them, and unlit until it does: the light
  // bar's colour comes from PadDrawing, and each player light set is lit (`on`).
  let { skin, players = 0 }: { skin: Skin; players?: number } = $props();

  const pad = $derived(SONY_PADS[skin]);
  const clip = $props.id();
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf('playstation', control);

  const body = $derived(smooth(whole(pad.outline)));
  /** The core, cut by the body's outline, so its lower edge is the body's own. */
  const core = $derived(pad.core && smooth(whole(pad.core)));

  /** The two of a part, right as the table gives it and left mirrored, with their controls. */
  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: readonly (readonly [number, number])[]) =>
        side === 'left' ? points.map(mirror) : points;
      const trigger = flip(pad.trigger.outline);
      const xs = trigger.map(([x]) => x);
      const ys = trigger.map(([, y]) => y);
      return {
        side,
        trigger: {
          control: `${side}_trigger` as const,
          d: smooth(trigger),
          box: {
            x: Math.min(...xs),
            y: Math.min(...ys),
            width: Math.max(...xs) - Math.min(...xs),
            height: Math.max(...ys) - Math.min(...ys)
          },
          label: flip([pad.trigger.label])[0]
        },
        shoulder: {
          control: `${side}_shoulder` as const,
          d: smooth(flip(pad.shoulder.outline)),
          label: flip([pad.shoulder.label])[0]
        }
      };
    })
  );

  /** The light bar's strips: one along each side of the touchpad, or one along the top edge. */
  const light = $derived(
    'side' in pad.light
      ? [pad.light.side, pad.light.side.map(mirror)].map(
          ([from, via, to]) => `M ${from.join(' ')} Q ${via.join(' ')} ${to.join(' ')}`
        )
      : [`M ${pad.light.top[0].join(' ')} H ${pad.light.top[1][0]}`]
  );

  /** The touchpad, narrowing towards the bottom, with rounded corners. */
  const touchpad = $derived.by(() => {
    const { x, y, width, height, narrow, radius: r } = pad.touchpad;
    const [right, bottom] = [x + width, y + height];
    return (
      `M ${x + r} ${y} H ${right - r} Q ${right} ${y} ${right} ${y + r} ` +
      `L ${right - narrow} ${bottom - r} Q ${right - narrow} ${bottom} ${right - narrow - r} ${bottom} ` +
      `H ${x + narrow + r} Q ${x + narrow} ${bottom} ${x + narrow} ${bottom - r} ` +
      `L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} Z`
    );
  });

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

  /** Create or Share on the left, Options on the right, leaning with the touchpad's edges, and on
   * a DualSense their icons printed above them. */
  const small = $derived([
    { control: 'back' as const, ...pad.start, x: 600 - pad.start.x, tilt: -pad.start.tilt },
    { control: 'start' as const, ...pad.start }
  ]);
</script>

{#each sides as { side, trigger } (side)}
  <g class="control trigger" data-control={trigger.control}>
    <clipPath id="{clip}-{side}"><path d={trigger.d} /></clipPath>
    <path class="cap" d={trigger.d} />
    <rect
      class="level"
      clip-path="url(#{clip}-{side})"
      x={trigger.box.x}
      y={trigger.box.y}
      width={trigger.box.width}
      height={trigger.box.height}
    />
    <path class="outline" d={trigger.d} />
    <text class="label" x={trigger.label[0]} y={trigger.label[1]} font-size="12"
      >{label(trigger.control)}</text
    >
  </g>
{/each}

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />
{#if core}
  <clipPath id="{clip}-body"><path d={body} /></clipPath>
  <path class="core" d={core} clip-path="url(#{clip}-body)" />
{/if}

{#each sides as { side, shoulder } (side)}
  <g class="control bar" data-control={shoulder.control}>
    <path class="cap" d={shoulder.d} />
    <text class="label" x={shoulder.label[0]} y={shoulder.label[1]} font-size="12"
      >{label(shoulder.control)}</text
    >
  </g>
{/each}

<!-- As padbench set it, or unlit: no pad says what its lights show. -->
{#each light as d (d)}
  <path class="light" data-light {d} />
{/each}

<g class="control touchpad" data-control="touchpad">
  <path class="cap surface" d={touchpad} />
</g>
<!-- The fingers on the touchpad, placed by the input code from each contact's position, as on
     every drawing with a touchpad (see Pad.svelte). -->
<g
  class="fingers"
  data-fingers
  data-x={pad.touchpad.x}
  data-y={pad.touchpad.y}
  data-width={pad.touchpad.width}
  data-height={pad.touchpad.height}
  data-narrow={pad.touchpad.narrow}
>
  {#each [0, 1] as finger (finger)}
    <g class="finger" data-finger={finger} visibility="hidden">
      <polyline class="trail" points="" />
      <circle class="tip" r="7" />
    </g>
  {/each}
</g>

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
    />
  {/each}
{/if}

{#each holes as hole (`${hole.x} ${hole.y}`)}
  <circle class="hole" cx={hole.x} cy={hole.y} r={pad.speaker.r} />
{/each}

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

{#if pad.dpad.well}
  <circle class="well" cx={pad.dpad.x} cy={pad.dpad.y} r={pad.dpad.well} />
{/if}
<Dpad x={pad.dpad.x} y={pad.dpad.y} kind="split" scale={pad.dpad.scale} />

{#if pad.face.well}
  <circle class="well" cx={pad.face.x} cy={pad.face.y} r={pad.face.well} />
{/if}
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

<g class="on-core">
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
</g>
