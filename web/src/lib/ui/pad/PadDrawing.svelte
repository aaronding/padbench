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
  let {
    layout,
    labels,
    paddles = []
  }: { layout: Layout; labels: LabelSet; paddles?: readonly Paddle[] } = $props();

  const viewBox = $derived(viewBoxOf(layout).join(' '));
</script>

<!-- The frame is a size container, so the drawing adapts to its own width, not the window's. -->
<div class="pad-frame">
  <svg class="pad-drawing" {viewBox} aria-hidden="true" data-layout={layout}>
    {#if layout === 'pad'}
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

    .pad-drawing :global(.body) {
      fill: var(--body);
      stroke: var(--edge);
      stroke-width: 2;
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

      .pad-drawing :global(.key:not(.pressed) > :is(.cap, .dish)) {
        fill: var(--direction);
      }

      .pad-drawing :global(:is(.shadow, .shine)) {
        display: none;
      }
    }
  }
</style>
