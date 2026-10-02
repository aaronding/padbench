<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import ArcadeStick from './ArcadeStick.svelte';
  import GameCubePad from './GameCubePad.svelte';
  import { viewBoxOf, type Layout, type Paddle } from './layouts';
  import Leverless from './Leverless.svelte';
  import LeverlessKeys from './LeverlessKeys.svelte';
  import Pad from './Pad.svelte';
  import { FIGHT_PADS, PADS } from './pads';
  import RetroPad from './RetroPad.svelte';
  import SonyPad from './SonyPad.svelte';
  import type { Skin } from './sony';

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
  // It is hidden from screen readers, who get the controls table beside it, and always runs left
  // to right: a controller's left stick is on the left in every language.
  //
  // `paddles` lists the back buttons or paddles the device has, which a pad or a fight pad draws.
  // `skin` draws a DualSense or a DualShock 4 as itself, in its own colours, whatever the layout,
  // with its light bar and player lights as `lights` says padbench set them.
  let {
    layout,
    labels,
    paddles = [],
    skin,
    lights
  }: {
    layout: Layout;
    labels: LabelSet;
    paddles?: readonly Paddle[];
    skin?: Skin;
    lights?: { light?: readonly [number, number, number]; players?: number };
  } = $props();

  /** The light bar's colour, where padbench set one that lights it. */
  const lightBar = $derived(
    lights?.light?.some((c) => c > 0) ? `rgb(${lights.light.join(' ')})` : undefined
  );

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
    style:--light-on={lightBar}
  >
    {#if skin}
      <SonyPad {skin} players={lights?.players} />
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

    /* A DualSense or a DualShock 4 drawn as itself keeps its pad's own colours in light and dark
       alike, as the pad does, and only its edge follows the mode, to set it off the page. */
    .pad-drawing[data-skin] {
      --button: var(--sony-part);
      --label: var(--sony-ink);
      --deep: color-mix(in oklab, var(--sony-part), black 55%);
    }

    .pad-drawing[data-skin='dualsense'] {
      --body: var(--dualsense-white);
      --edge: var(--dualsense-edge);
      --core: var(--dualsense-black);
      --surface: var(--dualsense-white);
      --print: color-mix(in oklab, var(--dualsense-black), var(--dualsense-white) 35%);
      --light-off: color-mix(in oklab, var(--dualsense-white), var(--dualsense-edge) 35%);
    }

    .pad-drawing[data-skin='dualshock-4'] {
      --body: var(--dualshock-black);
      --edge: var(--dualshock-edge);
      --core: var(--dualshock-black);
      --surface: color-mix(in oklab, var(--dualshock-black), var(--sony-ink) 5%);
      --print: var(--sony-ink);
      --light-off: color-mix(in oklab, var(--dualshock-black), var(--sony-ink) 22%);
      --well: var(--deep);
    }

    /* The DualShock 4's face buttons carry their symbols in their colours. */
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

    .pad-drawing :global(.core) {
      fill: var(--core);
    }

    .pad-drawing[data-skin] :global(.shadow) {
      fill: black;
    }

    .pad-drawing[data-skin] :global(.stick > .well) {
      fill: var(--deep);
    }

    .pad-drawing :global(.cap.surface) {
      fill: var(--surface);
    }

    /* What sits on the DualSense's black core is set in it, not in the white shell. */
    .pad-drawing :global(.on-core .socket) {
      fill: var(--deep);
    }

    /* The light bar and the player lights, as padbench set them, and unlit until it does. */
    .pad-drawing :global(.light) {
      fill: none;
      stroke: var(--light-on, var(--light-off));
      stroke-width: 5;
      stroke-linecap: round;
    }

    .pad-drawing :global(.player) {
      fill: var(--light-off);
    }

    /* Lit, white with the blue glow the pad's own show through its shell. */
    .pad-drawing :global(.player.on) {
      fill: var(--sony-led);
      filter: drop-shadow(0 0 1.5px var(--sony-led-glow));
    }

    .pad-drawing :global(.hole) {
      fill: var(--deep);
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

    .pad-drawing :global(.print) {
      opacity: 0.7;
    }

    /* What is printed on the body rather than on a button, in the body's own ink where it has
       one. */
    .pad-drawing :global(.print .glyph) {
      stroke: var(--print, var(--label));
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
        --body: Canvas;
        --edge: CanvasText;
        --button: Canvas;
        --label: CanvasText;
        --core: Canvas;
        --surface: Canvas;
        --print: CanvasText;
        --light-off: Canvas;
        --deep: Canvas;
        --well: Canvas;
      }

      .pad-drawing[data-skin] :global([data-control]) {
        --label: CanvasText;
      }

      .pad-drawing :global(:is(.light, .player)) {
        stroke: CanvasText;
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
