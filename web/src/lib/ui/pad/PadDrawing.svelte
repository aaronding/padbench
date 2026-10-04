<script lang="ts">
  import type { PadColours } from '$lib/input/contract';
  import type { LabelSet } from '$lib/model/controls';
  import ArcadeStick from './ArcadeStick.svelte';
  import GameCubePad from './GameCubePad.svelte';
  import { viewBoxOf, type Layout, type Paddle } from './layouts';
  import Leverless from './Leverless.svelte';
  import LeverlessKeys from './LeverlessKeys.svelte';
  import { paintOf } from './nintendo';
  import NintendoPad from './NintendoPad.svelte';
  import Pad from './Pad.svelte';
  import { FIGHT_PADS, PADS } from './pads';
  import RetroPad from './RetroPad.svelte';
  import type { Skin } from './skins';
  import SonyPad from './SonyPad.svelte';
  import type { Motor } from '../vibrate';

  // The controller drawing. It is built once; live input only changes it through the DOM, never by
  // rebuilding it:
  //   - the class `pressed` on an element with data-control="south" (and so on) lights it;
  //   - --x and --y (-1 to 1) on an element with data-stick="left", "right" or "dpad" move a
  //     stick or the lever, and the class `moved` on it, while it is off centre, lights a
  //     stick's gate ring or the lever's ball, so a moved stick never looks like a clicked one;
  //   - --value (0 to 1) on a trigger's data-control element fills it;
  //   - the text of an element with data-readout="numpad", on the arcade stick's ball and beside
  //     the leverless boards' and the fight pad's directions, shows the direction in numpad
  //     notation (model/notation.ts);
  //   - on a pad with a touchpad, each element with data-finger inside the one with data-fingers is
  //     a finger: shown while it is down, with its tip moved to where it is and its trail through
  //     where it just was.
  // It is hidden from screen readers, who get the Controller tab's grid of controls, and always
  // runs left to right: a controller's left stick is on the left in every language.
  //
  // `paddles` lists the back buttons or paddles the device has, which a pad or a fight pad draws.
  // `skin` draws a DualSense, a DualShock 4 or a Switch Pro Controller as itself, in the colours
  // every drawing has, whatever the layout, with its lights as `lights` says. A Sony pad's light
  // bar and player lights are drawn as padbench set them; the light bar glows while it is lit
  // (data-lit), and `lens` shows the player lights magnified while the light test counts them. A
  // Switch Pro Controller's player lights are drawn as the pad reports them, lit and flashing,
  // and its Home ring as padbench set it; in the default skin it takes `colours`, the colours it
  // stores of itself (data-colours). `motors` shows a drawing's motors in its grips while Vibrate
  // tests them (data-motors): the one playing, both, or `still` between steps (Motors.svelte).
  let {
    layout,
    labels,
    paddles = [],
    skin,
    lights,
    colours,
    lens = false,
    motors
  }: {
    layout: Layout;
    labels: LabelSet;
    paddles?: readonly Paddle[];
    skin?: Skin;
    /** The light bar's colour; the player lights lit, and on a Switch Pro Controller those
     * flashing, a bit each from player 1's; and a Switch Pro Controller's Home ring, its
     * brightness from 0 to 15, where padbench set one. */
    lights?: {
      light?: readonly [number, number, number];
      players?: number;
      flashing?: number;
      home?: number;
    };
    colours?: PadColours;
    lens?: boolean;
    motors?: Motor | 'still';
  } = $props();

  /** The light bar's colour, where padbench set one that lights it. */
  const lightBar = $derived(
    lights?.light?.some((c) => c > 0) ? `rgb(${lights.light.join(' ')})` : undefined
  );

  /** The colours a Switch Pro Controller stores, where it stores them, as its drawing paints them
   * in the default skin. */
  const stored = $derived(skin === 'switch-pro' && colours ? paintOf(colours) : undefined);

  const viewBox = $derived(viewBoxOf(layout, skin).join(' '));
</script>

<!-- The frame is a size container, so the drawing adapts to its own width, not the window's. -->
<div class="pad-frame">
  <svg
    class="pad-drawing"
    {viewBox}
    aria-hidden="true"
    data-layout={layout}
    data-skin={skin}
    data-lit={lightBar ? '' : undefined}
    data-colours={stored ? '' : undefined}
    data-motors={motors}
    style:--light-on={lightBar}
    style:--stored-body={stored?.body}
    style:--stored-buttons={stored?.buttons}
    style:--stored-label={stored?.label}
    style:--stored-ink={stored?.ink}
    style:--stored-grip-left={stored?.grips?.[0]}
    style:--stored-grip-right={stored?.grips?.[1]}
  >
    {#if skin === 'switch-pro'}
      <NintendoPad
        {skin}
        players={lights?.players}
        flashing={lights?.flashing}
        home={lights?.home}
      />
    {:else if skin}
      <SonyPad {skin} players={lights?.players} {lens} />
    {:else if layout === 'pad'}
      <Pad pad={PADS[labels]} {labels} {paddles} />
    {:else if layout === 'fight-pad'}
      <Pad pad={FIGHT_PADS[labels]} {labels} {paddles} />
    {:else if layout === 'retro'}
      <RetroPad {labels} />
    {:else if layout === 'gamecube'}
      <GameCubePad />
    {:else if layout === 'arcade'}
      <ArcadeStick {labels} />
    {:else if layout === 'leverless'}
      <Leverless {labels} />
    {:else}
      <LeverlessKeys {labels} />
    {/if}
  </svg>
</div>

<style>
  @layer components {
    .pad-frame {
      container-type: inline-size;
    }

    .pad-drawing {
      /* Colours come only from the --pad-* tokens; these fallbacks stand in until the skins
         define them. Every other shade is mixed from them. */
      --body: var(--pad-body, light-dark(#fdfcff, #25212e));
      --edge: var(--pad-edge, light-dark(#aaa3bb, #07060a));
      --button: var(--pad-button, light-dark(#ebe8f3, #3b3648));
      --label: var(--pad-label, light-dark(#342f40, #e6e2ef));
      --lit: var(--pad-lit, light-dark(#7c3aed, #a78bfa));
      --lit-label: var(--pad-lit-label, light-dark(#ffffff, #1a1523));
      --direction: var(--pad-direction, light-dark(#9b2a24, #8d2722));
      --direction-label: var(--pad-direction-label, #ffffff);
      --well: color-mix(in oklab, var(--body), var(--edge) 22%);

      display: block;
      direction: ltr;
      inline-size: 100%;
      block-size: auto;
      font-family: system-ui, sans-serif;
      font-weight: 650;
      stroke-linejoin: miter;
      stroke-linecap: round;
    }

    /* A pad drawn as itself takes the same tokens as every drawing, so it follows the mode and
       the skin as they do, and only adds the shades of what the others lack: the bezel round a
       DualSense's touchpad, and the lights unlit, the strips a frosted shade of the bezel they lie
       in and the player lights a deeper one on its lip. A Sony pad's lit player light is white,
       with its blue glow. */
    .pad-drawing[data-skin] {
      --bezel: color-mix(in oklab, var(--body), var(--label) 24%);
      --light-off: color-mix(in oklab, var(--bezel), var(--body) 45%);
      --player-off: color-mix(in oklab, var(--bezel), var(--label) 30%);
      --led: var(--sony-led);
      --led-glow: var(--sony-led-glow);
    }

    /* A Switch Pro Controller's own shades: its grips a shade of the body, where the pad stores
       no colour of its own for them, and its lights unlit, the player lights in a deep shade of
       the shell and the ring round Home in a lighter one. Lit, they are green, with its glow. */
    .pad-drawing[data-skin='switch-pro'] {
      --grip: color-mix(in oklab, var(--body), var(--edge) 9%);
      --player-off: color-mix(in oklab, var(--body), var(--edge) 55%);
      --ring-off: color-mix(in oklab, var(--body), var(--edge) 30%);
      --led: var(--switch-led);
      --led-glow: var(--switch-led-glow);
    }

    /* In the default skin, a Switch Pro Controller in the colours it stores of itself: its body,
       its buttons, their labels in black or white, whichever reads better on them (nintendo.ts),
       and its grips where it stores those too. The outline keeps the edge colour, so a dark pad
       still stands out on a dark page. What must stand out from the body itself is edged in black
       or white instead, whichever reads better on it, since the edge colour may not on a body of
       the pad's own colour: a pressed control's heavier outline, and a lit light, which so keeps
       3:1 against the body. The High contrast skin and forced colours keep the tokens. */
    @media (forced-colors: none) {
      :global(:root:not([data-skin='contrast'])) .pad-drawing[data-colours] {
        --body: var(--stored-body);
        --button: var(--stored-buttons);
        --label: var(--stored-label);
        --grip-left: var(--stored-grip-left, var(--grip));
        --grip-right: var(--stored-grip-right, var(--grip));
      }

      :global(:root:not([data-skin='contrast']))
        .pad-drawing[data-colours]
        :global(:is(.pressed .cap, .player:is(.on, .flashing), .ring:not([data-ring='off']))) {
        stroke: var(--stored-ink);
      }
    }

    /* The DualShock 4's face buttons carry their symbols in their colours, each deep enough in
       light mode to read on its button. */
    .pad-drawing[data-skin='dualshock-4'] :global([data-control='north']) {
      --label: var(--ps-triangle);
    }

    .pad-drawing[data-skin='dualshock-4'] :global([data-control='east']) {
      --label: var(--ps-circle);
    }

    .pad-drawing[data-skin='dualshock-4'] :global([data-control='south']) {
      --label: var(--ps-cross);
    }

    .pad-drawing[data-skin='dualshock-4'] :global([data-control='west']) {
      --label: var(--ps-square);
    }

    .pad-drawing :global(.body) {
      fill: var(--body);
      stroke: var(--edge);
      stroke-width: 2;
    }

    /* Where a shell's parts meet: the DualSense's, and a Switch Pro Controller's grips and face,
       whose outline is drawn again over the grips' edges. */
    .pad-drawing :global(.seam) {
      fill: none;
      stroke: var(--edge);
      stroke-width: 1.25;
    }

    .pad-drawing :global(.grip) {
      fill: var(--grip-right, var(--grip));
    }

    .pad-drawing :global(.grip[data-grip='left']) {
      fill: var(--grip-left, var(--grip));
    }

    .pad-drawing :global(.edge) {
      fill: none;
      stroke: var(--edge);
      stroke-width: 2;
    }

    .pad-drawing :global(.bezel) {
      fill: var(--bezel);
      stroke: var(--edge);
      stroke-width: 1.5;
    }

    /* The light bar and the player lights, as padbench set them or a Switch Pro Controller
       reports them, and unlit until then. Lit, each glows in its colour, as the pad's own shine
       through its shell: the light bar in the colour padbench set, and a player light in its own,
       ringed in the edge colour under its fill, so it stands out at 3:1 from the bezel or the body
       round it even where that is a light grey. */
    .pad-drawing :global(.light) {
      fill: none;
      stroke: var(--light-on, var(--light-off));
      stroke-width: 5;
      stroke-linecap: round;
    }

    .pad-drawing[data-lit] :global(.light) {
      filter: drop-shadow(0 0 2.5px var(--light-on));
    }

    .pad-drawing :global(.player) {
      fill: var(--player-off);
    }

    .pad-drawing :global(.player.on) {
      fill: var(--led);
      stroke: var(--edge);
      stroke-width: 1.5;
      paint-order: stroke;
      filter: drop-shadow(0 0 1.5px var(--led-glow));
    }

    /* A Switch Pro Controller's flashing light blinks twice a second, where the system allows
       motion, and is half lit where it does not. */
    .pad-drawing :global(.player.flashing) {
      fill: color-mix(in oklab, var(--led), var(--player-off));
      stroke: var(--edge);
      stroke-width: 1.5;
      paint-order: stroke;
    }

    @media (prefers-reduced-motion: no-preference) {
      .pad-drawing :global(.player.flashing) {
        animation: flash 500ms step-end infinite;
      }
    }

    @keyframes flash {
      0% {
        fill: var(--led);
        filter: drop-shadow(0 0 1.5px var(--led-glow));
      }

      50%,
      100% {
        fill: var(--player-off);
        stroke: none;
      }
    }

    /* The ring round a Switch Pro Controller's Home, as padbench set it: unlit, dim or bright,
       edged so it shows on a light body too. */
    .pad-drawing :global(.ring) {
      fill: var(--ring-off);
      stroke: var(--edge);
      stroke-width: 1;
    }

    .pad-drawing :global(.ring[data-ring='dim']) {
      fill: color-mix(in oklab, var(--led) 60%, var(--ring-off));
      filter: drop-shadow(0 0 1px var(--led-glow));
    }

    .pad-drawing :global(.ring[data-ring='bright']) {
      fill: var(--led);
      stroke-width: 1.5;
      filter: drop-shadow(0 0 3px var(--led-glow));
    }

    /* The lens the light test shows the player lights through, in a bezel of its own, its lights
       outlined and glowing in proportion. */
    .pad-drawing :global(.lens .frame) {
      fill: var(--bezel);
      stroke: var(--edge);
      stroke-width: 2;
    }

    .pad-drawing :global(.lens .player.on) {
      stroke-width: 3;
      filter: drop-shadow(0 0 4px var(--led-glow));
    }

    .pad-drawing :global(.hole) {
      fill: color-mix(in oklab, var(--body), var(--edge) 55%);
    }

    .pad-drawing :global(.shadow) {
      fill: var(--edge);
      opacity: 0.18;
    }

    .pad-drawing :global(.rim) {
      fill: color-mix(in oklab, var(--body), var(--edge) 40%);
      stroke: var(--edge);
      stroke-width: 2;
    }

    .pad-drawing :global(:is(.well, .socket)) {
      fill: var(--well);
    }

    .pad-drawing :global(.gate) {
      fill: none;
      stroke: var(--edge);
      stroke-width: 1.5;
      stroke-dasharray: 2 5;
      opacity: 0.6;
    }

    .pad-drawing :global(:is(.cap, .ball, .hub)) {
      fill: var(--button);
      stroke: var(--edge);
      stroke-width: 1.5;
    }

    /* What is printed on the body rather than on a button. */
    .pad-drawing :global(.print) {
      opacity: 0.7;
    }

    .pad-drawing :global(.plate) {
      fill: color-mix(in oklab, var(--button), var(--edge) 10%);
      stroke: var(--edge);
      stroke-width: 1.5;
    }

    .pad-drawing :global(.dish) {
      fill: color-mix(in oklab, var(--button), var(--edge) 12%);
    }

    .pad-drawing :global(.shaft) {
      fill: var(--edge);
    }

    .pad-drawing :global(.shine) {
      fill: var(--body);
      opacity: 0.55;
    }

    .pad-drawing :global(.label) {
      fill: var(--label);
      text-anchor: middle;
      dominant-baseline: central;
      pointer-events: none;
    }

    .pad-drawing :global(.glyph) {
      fill: none;
      stroke: var(--label);
      stroke-width: 2;
    }

    .pad-drawing :global(.glyph .solid) {
      fill: var(--label);
      stroke: none;
    }

    /* Sticks and the lever move without transitions: the drawing shows the input as it is. */
    .pad-drawing :global(.stick .knob) {
      transform: translate(calc(var(--x, 0) * 16px), calc(var(--y, 0) * 16px));
    }

    .pad-drawing :global(.stick.mini .knob) {
      transform: translate(calc(var(--x, 0) * 11px), calc(var(--y, 0) * 11px));
    }

    .pad-drawing :global(.lever .knob) {
      transform: translate(calc(var(--x, 0) * 24px), calc(var(--y, 0) * 24px));
    }

    /* Moved: a stick's gate ring lights, and its knob stays unlit, unlike a click. The lever has
       no click, so its ball's border lights instead. */
    .pad-drawing :global(.stick.moved > .gate) {
      stroke: var(--lit);
      stroke-width: 2.5;
      stroke-dasharray: none;
      opacity: 1;
    }

    .pad-drawing :global(.lever.moved .ball) {
      stroke: var(--lit);
      stroke-width: 4;
    }

    .pad-drawing :global(.level) {
      fill: var(--lit);
      transform-box: fill-box;
      transform-origin: bottom;
      transform: scaleY(var(--value, 0));
    }

    /* A DualSense's or a DualShock 4's trigger stands behind its shoulder, so its fill rises from
       behind the shoulder, in the shoulder's shape: --value of the way from the shoulder's top to
       the trigger's (--reach), so all of the trigger that shows fills from the first pull. */
    .pad-drawing :global(.rise) {
      fill: var(--lit);
      transform: translateY(calc(var(--value, 0) * var(--reach, 0) * -1px));
    }

    .pad-drawing :global(.trigger .outline) {
      fill: none;
      stroke: var(--edge);
      stroke-width: 1.5;
    }

    .pad-drawing :global(.trigger .cap) {
      stroke: none;
    }

    /* Directions on arcade sticks and leverless boards stand out in their own colour. Before the
       pressed rules, which match as strongly and so win over them. */
    .pad-drawing :global(.direction :is(.cap, .ball)) {
      fill: var(--direction);
    }

    .pad-drawing :global(.direction .dish) {
      fill: color-mix(in oklab, var(--direction), var(--edge) 14%);
    }

    /* A key's sides are a shade deeper than its top face, as a keycap's are. */
    .pad-drawing :global(.key > .cap) {
      fill: color-mix(in oklab, var(--direction), black 13%);
    }

    .pad-drawing :global(.key > .dish) {
      fill: var(--direction);
    }

    .pad-drawing :global(.direction .label) {
      fill: var(--direction-label);
    }

    .pad-drawing :global(.direction .glyph) {
      stroke: var(--direction-label);
    }

    .pad-drawing :global(.direction .glyph .solid) {
      fill: var(--direction-label);
    }

    /* A finger on the touchpad, and where it just was. */
    .pad-drawing :global(.finger .tip) {
      fill: var(--lit);
      stroke: var(--label);
      stroke-width: 2;
    }

    .pad-drawing :global(.finger .trail) {
      fill: none;
      stroke: var(--lit);
      stroke-width: 6;
      stroke-linecap: round;
      stroke-linejoin: round;
      opacity: 0.5;
    }

    /* Pressed: lit, pushed in, and outlined more heavily, so it shows without colour too. */
    .pad-drawing :global(.pressed :is(.cap, .outline)) {
      fill: var(--lit);
      stroke: var(--label);
      stroke-width: 3.5;
    }

    .pad-drawing :global(.trigger.pressed .outline) {
      fill: none;
    }

    .pad-drawing :global(.pressed .label) {
      fill: var(--lit-label);
    }

    .pad-drawing :global(.pressed .glyph) {
      stroke: var(--lit-label);
    }

    .pad-drawing :global(.pressed .glyph .solid) {
      fill: var(--lit-label);
    }

    .pad-drawing :global(.pressed .dish) {
      fill: color-mix(in oklab, var(--lit), var(--lit-label) 25%);
    }

    .pad-drawing :global(.round.pressed .cap) {
      transform-box: fill-box;
      transform-origin: center;
      transform: scale(0.93);
    }

    /* Narrow, as at phone width, the drawing shrinks with its labels: stick labels grow to stay
       readable, still inside the knob's dish, and the small buttons grow whole, icon and all,
       with room left around them. */
    @container (inline-size < 480px) {
      .pad-drawing :global(.stick .label) {
        font-size: 17px;
      }

      .pad-drawing :global(.small > .face) {
        transform-box: fill-box;
        transform-origin: center;
        transform: scale(1.4);
      }
    }

    @media (forced-colors: active) {
      .pad-drawing {
        --body: Canvas;
        --edge: CanvasText;
        --button: Canvas;
        --label: CanvasText;
        --lit: Highlight;
        --lit-label: HighlightText;
        --direction: Canvas;
        --direction-label: CanvasText;
        --well: Canvas;
      }

      .pad-drawing[data-skin] {
        --bezel: Canvas;
        --light-off: Canvas;
        --player-off: Canvas;
      }

      .pad-drawing[data-skin='switch-pro'] {
        --grip: Canvas;
        --player-off: Canvas;
        --ring-off: Canvas;
      }

      .pad-drawing[data-skin] :global([data-control]) {
        --label: CanvasText;
      }

      /* The lights in the system's colours too, with no glow, lit and unlit told apart by shape
         as well: the light bar a thin line until it is lit, and a player light an outline until
         it is lit, and then filled, with a dashed ring round it while it flashes. The ring round
         Home is an outline unlit, a heavier dashed one dim, and filled bright. */
      .pad-drawing :global(:is(.light, .player, .ring)) {
        stroke: CanvasText;
      }

      .pad-drawing :global(.player.flashing) {
        fill: CanvasText;
        outline: 1px dashed CanvasText;
        outline-offset: 1.5px;
        animation: none;
      }

      .pad-drawing :global(.ring:is([data-ring='dim'], [data-ring='bright'])) {
        filter: none;
      }

      .pad-drawing :global(.ring[data-ring='dim']) {
        fill: Canvas;
        stroke-width: 2.5;
        stroke-dasharray: 2 2;
      }

      .pad-drawing :global(.ring[data-ring='bright']) {
        fill: CanvasText;
      }

      .pad-drawing:not([data-lit]) :global(.light) {
        stroke-width: 1.5;
      }

      .pad-drawing[data-lit] :global(.light) {
        filter: none;
      }

      .pad-drawing :global(.player.on) {
        fill: CanvasText;
        filter: none;
      }

      .pad-drawing :global(.lens .frame) {
        stroke: CanvasText;
      }

      .pad-drawing :global(.lens .player.on) {
        filter: none;
      }

      .pad-drawing :global(.key:not(.pressed) > :is(.cap, .dish)) {
        fill: var(--direction);
      }

      .pad-drawing :global(:is(.shadow, .shine)) {
        display: none;
      }
    }
  }
</style>
