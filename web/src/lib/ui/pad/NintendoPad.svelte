<script lang="ts">
  import { labelOf } from '$lib/model/controls';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Motors from './Motors.svelte';
  import { NINTENDO_PADS, ringOf, type NintendoSkin } from './nintendo';
  import Round from './Round.svelte';
  import { mirror, smooth, whole, type Half } from './shapes';
  import Stick from './Stick.svelte';

  // A Switch Pro Controller, drawn as itself from its entry in NINTENDO_PADS: the real pad's
  // outline and parts, in the colours every drawing has, or in the default skin in the colours
  // the pad stores, which PadDrawing paints its body, buttons and grips in. Its controls carry
  // data-control as every drawing's do. Its triggers and shoulders are drawn first, behind the
  // body, so only what stands above its top edge shows, as on the pad; ZL and ZR only click, so
  // they have no fill, and light as a button does. Its player lights are drawn as the pad reports
  // them, each lit (`on`) or flashing, and unlit until it has said; its Home ring as padbench set
  // it, unlit, dim or bright, since nothing reads it back. Its motors show in its grips while
  // Vibrate tests them (Motors.svelte).
  let {
    skin,
    players = 0,
    flashing = 0,
    home
  }: { skin: NintendoSkin; players?: number; flashing?: number; home?: number } = $props();

  const pad = $derived(NINTENDO_PADS[skin]);
  const capture = $derived(pad.capture);
  const clip = $props.id();
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf('nintendo', control);

  const body = $derived(smooth(whole(pad.outline)));

  /** The two of each part, right as the table gives it and left mirrored, with their controls,
   * and each grip: its seam, and all that lies under it, which the body clips: from the seam's
   * inner end down to the box's foot, out to the box's side, and up to the seam's outer end. */
  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: Half) => (side === 'left' ? points.map(mirror) : points);
      const grip = flip(pad.grip);
      const seam = smooth(grip, false);
      const [[, outer], [inner]] = [grip[0], grip.at(-1)!];
      const [edge, foot] = [side === 'left' ? 0 : 600, pad.viewBox[1] + pad.viewBox[3]];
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
        grip: { seam, under: `${seam} L ${inner} ${foot} L ${edge} ${foot} L ${edge} ${outer} Z` }
      };
    })
  );

  /** Whether a light's bit is set in a mask, from player 1's. */
  const has = (mask: number, i: number) => ((mask >> i) & 1) === 1;

  /** A ring between two radii round the origin, as one shape. */
  const annulus = (outer: number, inner: number) =>
    [outer, inner]
      .map((r) => `M ${r} 0 A ${r} ${r} 0 1 1 ${-r} 0 A ${r} ${r} 0 1 1 ${r} 0 Z`)
      .join(' ');

  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;
</script>

<!-- Behind the body, as on the pad: the triggers, then the shoulder buttons in front of them. -->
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

<!-- The grips, in the colours the pad stores for them, and the seams where they meet the face,
     inside the outline, which is drawn again over their edges. -->
<clipPath id="{clip}-body"><path d={body} /></clipPath>
<g clip-path="url(#{clip}-body)">
  {#each sides as { side, grip } (side)}
    <path class="grip" data-grip={side} d={grip.under} />
    <path class="seam" d={grip.seam} />
  {/each}
</g>
<path class="edge" d={body} />

<Motors x={pad.motor.x} y={pad.motor.y} coil />

<!-- On the bottom edge between the grips, as the pad reports them; a light both lit and flashing
     shows lit. -->
{#each [0, 1, 2, 3] as i (i)}
  {@const p = pad.players}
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

<Round control="back" x={600 - pad.start.x} y={pad.start.y} r={pad.start.r} glyph="minus" small />
<Round control="start" x={pad.start.x} y={pad.start.y} r={pad.start.r} glyph="plus" small />

<g class="control square small" data-control="misc1" transform="translate({capture.x} {capture.y})">
  <g class="face">
    <rect
      class="socket"
      x={-capture.side / 2 - 2.5}
      y={-capture.side / 2 - 2.5}
      width={capture.side + 5}
      height={capture.side + 5}
      rx="4.5"
    />
    <rect
      class="cap"
      x={-capture.side / 2}
      y={-capture.side / 2}
      width={capture.side}
      height={capture.side}
      rx="3"
    />
    <Glyph name="capture" size={capture.side * 0.8} />
  </g>
</g>

<!-- Home in its ring, which grows with it at small sizes, and lights as padbench set it. -->
<g
  class="control round small"
  data-control="guide"
  transform="translate({pad.home.x} {pad.home.y})"
>
  <g class="face">
    <path
      class="ring"
      data-ring={ringOf(home)}
      d={annulus(pad.home.ring, pad.home.r + 1.5)}
      fill-rule="evenodd"
    />
    <circle class="cap" r={pad.home.r} />
    <Glyph name="home" size={pad.home.r * 0.95} />
  </g>
</g>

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
/>
<Stick
  control="right_stick"
  stick="right"
  x={pad.sticks[1][0]}
  y={pad.sticks[1][1]}
  label={label('right_stick')}
/>
