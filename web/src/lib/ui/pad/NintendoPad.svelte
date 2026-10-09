<script lang="ts">
  import { labelOf, type Control } from '$lib/model/controls';
  import { familyWord } from '$lib/model/labels';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Motors from './Motors.svelte';
  import { NINTENDO_PADS, ringOf, type NintendoSkin } from './nintendo';
  import Round from './Round.svelte';
  import { mirror, smooth, whole, type Half } from './shapes';
  import Stick from './Stick.svelte';

  // A Switch Pro Controller or a Switch 2 Pro Controller, drawn as itself from its entry in
  // NINTENDO_PADS: the real pad's outline and parts, drawn as the DualSense is, in the colours
  // every drawing has. Its controls carry data-control as every drawing's do, and the labels its
  // family prints. Its triggers and shoulders are drawn first, behind the body, so only what
  // stands above its top edge shows, as on the pad; ZL and ZR only click, so they have no fill,
  // and light as a button does. GL and GR, on the back of a Switch 2 Pro Controller's grips, are
  // tabs below them, behind the body too. A Switch Pro Controller's player lights are drawn as the
  // pad reports them, each lit (`on`) or flashing, and unlit until it has said; its Home ring as
  // padbench last set it, unlit, dim or bright, and unknown until then, since the pad cannot
  // report it. Its motors show in its grips while Vibrate tests them (Motors.svelte).
  let {
    skin,
    players = 0,
    flashing = 0,
    home
  }: { skin: NintendoSkin; players?: number; flashing?: number; home?: number } = $props();

  const pad = $derived(NINTENDO_PADS[skin]);
  const clip = $props.id();
  /** A control's label: the word the pad's family prints on it, or Nintendo's. */
  const label = (control: Control) =>
    familyWord(control, { labels: 'nintendo', printed: pad.printed }) ??
    labelOf('nintendo', control);

  const body = $derived(smooth(whole(pad.outline)));

  /** The two of each part, right as the table gives it and left mirrored, with their controls,
   * and each grip's seam, which runs beyond the outline and is clipped by the body. */
  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: Half) => (side === 'left' ? points.map(mirror) : points);
      return {
        side,
        trigger: {
          control: `${side}_trigger` as const,
          d: smooth(flip(pad.trigger.outline)),
          label: flip([pad.trigger.label])[0]
        },
        shoulder: {
          control: `${side}_shoulder` as const,
          d: smooth(flip(pad.shoulder.outline)),
          label: flip([pad.shoulder.label])[0]
        },
        seam: smooth(flip(pad.grip), false)
      };
    })
  );

  /** GR and GL, the right as the table gives it and the left mirrored, where the pad has them. */
  const paddles = $derived(
    pad.paddle
      ? [
          { control: 'right_paddle1' as const, ...pad.paddle },
          {
            control: 'left_paddle1' as const,
            x: 600 - pad.paddle.x,
            y: pad.paddle.y,
            tilt: -pad.paddle.tilt
          }
        ]
      : []
  );

  /** Whether a light's bit is set in a mask, from player 1's. */
  const has = (mask: number, i: number) => ((mask >> i) & 1) === 1;

  /** A ring between two radii round the origin, as one shape. */
  const annulus = (outer: number, inner: number) =>
    [outer, inner]
      .map((r) => `M ${r} 0 A ${r} ${r} 0 1 1 ${-r} 0 A ${r} ${r} 0 1 1 ${r} 0 Z`)
      .join(' ');

  /** Each face button, and which way it sits from their centre: across, by `across`, or up and
   * down, by `down`. */
  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;
</script>

{#snippet square(control: 'misc1' | 'misc2', at: { x: number; y: number; side: number })}
  <!-- A square button, Capture or C, in its socket. -->
  <g class="control square small" data-control={control} transform="translate({at.x} {at.y})">
    <g class="face">
      <rect
        class="socket"
        x={-at.side / 2 - 2.5}
        y={-at.side / 2 - 2.5}
        width={at.side + 5}
        height={at.side + 5}
        rx="4.5"
      />
      <rect class="cap" x={-at.side / 2} y={-at.side / 2} width={at.side} height={at.side} rx="3" />
      {#if control === 'misc1'}
        <Glyph name="capture" size={at.side * 0.8} />
      {:else}
        <text class="label" font-size={at.side * 0.65}>{label(control)}</text>
      {/if}
    </g>
  </g>
{/snippet}

<!-- Behind the body, as on the pad: GL and GR, below the grips, then the triggers, then the
     shoulder buttons in front of them. -->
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

{#each sides as { side, trigger } (side)}
  <g class="control bar" data-control={trigger.control}>
    <path class="cap" d={trigger.d} />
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

<!-- The seams where the grips meet the face, with no fill of their own, as a DualSense's grips
     have none, clipped to the outline. -->
<clipPath id="{clip}-body"><path d={body} /></clipPath>
<g clip-path="url(#{clip}-body)">
  {#each sides as { side, seam } (side)}
    <path class="seam" d={seam} />
  {/each}
</g>

<Motors x={pad.motor.x} y={pad.motor.y} coil />

<!-- On the bottom edge between the grips, as the pad reports them; a light both lit and flashing
     shows lit. -->
{#if pad.players}
  {@const p = pad.players}
  {#each [0, 1, 2, 3] as i (i)}
    <rect
      class="player"
      class:on={has(players, i)}
      class:flashing={!has(players, i) && has(flashing, i)}
      data-player={i}
      x={300 + (i - 1.5) * p.spacing - p.width / 2}
      y={p.y - p.height / 2}
      width={p.width}
      height={p.height}
      rx="1"
    />
  {/each}
{/if}

<Round control="back" x={600 - pad.start.x} y={pad.start.y} r={pad.start.r} glyph="minus" small />
<Round control="start" x={pad.start.x} y={pad.start.y} r={pad.start.r} glyph="plus" small />

{@render square('misc1', pad.capture)}
{#if pad.c}
  {@render square('misc2', pad.c)}
{/if}

<!-- Home, in its ring where it has one, which grows with it at small sizes, and lights as padbench
     last set it, or shows it unknown; with none, in a socket as the other small buttons are. -->
<g
  class="control round small"
  data-control="guide"
  transform="translate({pad.home.x} {pad.home.y})"
>
  <g class="face">
    {#if pad.home.ring}
      <path
        class="ring"
        data-ring={ringOf(home)}
        d={annulus(pad.home.ring, pad.home.r + 1.5)}
        fill-rule="evenodd"
      />
    {:else}
      <circle class="socket" r={pad.home.r + 3} />
    {/if}
    <circle class="cap" r={pad.home.r} />
    <Glyph name="home" size={pad.home.r * 0.95} />
  </g>
</g>

<Dpad x={pad.dpad.x} y={pad.dpad.y} kind="cross" scale={pad.dpad.scale} />

{#each FACE as [control, dx, dy] (control)}
  <Round
    {control}
    x={pad.face.x + dx * pad.face.across}
    y={pad.face.y + dy * pad.face.down}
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
