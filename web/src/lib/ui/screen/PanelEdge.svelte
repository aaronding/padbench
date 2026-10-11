<!--
  The details panel's edge beside the stage (docs/plan.md, Layout), where it is docked: dragging it
  sets the panel's width, kept in this browser (screen-state.svelte.ts), from 16rem to as wide as
  leaves the stage 30rem, and a double-click gives the panel back its own width, which follows the
  window. For the keyboard it is a separator: the arrow keys move it a step, with Shift a larger
  one, and Home and End take the panel to its narrowest and its widest. Its side follows the
  panel's, and towards the stage is wider, whatever the page's direction.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getScreen } from './screen-state.svelte';

  let { start }: { start: boolean } = $props();

  const screen = getScreen();

  /** A step of the arrow keys, and with Shift; the panel's least width and the least the stage
   * keeps beside it, in rem. */
  const STEP_PX = 16;
  const BIG_STEP_PX = 64;
  const LEAST_REM = 16;
  const STAGE_REM = 30;

  let edge: HTMLElement;
  /** The panel's width as laid out, for screen readers, and the bounds the edge keeps to. */
  let width = $state(0);
  let least = $state(0);
  let most = $state(0);

  onMount(() => {
    const panel = document.getElementById('details');
    if (!panel) return;
    const bounds = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      least = LEAST_REM * rem;
      most = Math.max(least, innerWidth - STAGE_REM * rem);
    };
    bounds();
    const observer = new ResizeObserver(() => {
      width = Math.round(panel.getBoundingClientRect().width);
      bounds();
    });
    observer.observe(panel);
    addEventListener('resize', bounds);
    return () => {
      observer.disconnect();
      removeEventListener('resize', bounds);
    };
  });

  /** Which way a move to the right widens the panel: where the panel is on the right, it narrows
   * it. */
  function towards(): number {
    const rtl = getComputedStyle(edge).direction === 'rtl';
    return start === rtl ? -1 : 1;
  }

  function set(px: number): void {
    screen.panelWidth = Math.round(Math.min(most, Math.max(least, px)));
  }

  function down(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const from = width;
    const x = event.clientX;
    const sign = towards();
    edge.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => set(from + sign * (moved.clientX - x));
    const up = () => {
      edge.removeEventListener('pointermove', move);
      edge.removeEventListener('pointerup', up);
      edge.removeEventListener('pointercancel', up);
      screen.keepPanel();
    };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', up);
    edge.addEventListener('pointercancel', up);
  }

  function keys(event: KeyboardEvent): void {
    const step = event.shiftKey ? BIG_STEP_PX : STEP_PX;
    if (event.key === 'ArrowRight') set(width + towards() * step);
    else if (event.key === 'ArrowLeft') set(width - towards() * step);
    else if (event.key === 'Home') set(least);
    else if (event.key === 'End') set(most);
    else return;
    event.preventDefault();
    screen.keepPanel();
  }

  /** Gives the panel back its own width. */
  function reset(): void {
    screen.panelWidth = undefined;
    screen.keepPanel();
  }
</script>

<!-- A focusable separator with a value is a widget, the window splitter of WAI-ARIA's patterns,
     which Svelte's checks take for a static line. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={edge}
  class="edge"
  class:start
  role="separator"
  aria-orientation="vertical"
  aria-controls="details"
  aria-label={m.details_resize()}
  aria-valuenow={width}
  aria-valuemin={Math.round(least)}
  aria-valuemax={Math.round(most)}
  title={m.details_resize_hint()}
  tabindex="0"
  onpointerdown={down}
  ondblclick={reset}
  onkeydown={keys}
  data-panel-edge
></div>

<style>
  @layer components {
    /* Over the panel's edge beside the stage, its full height, a little wider than the line it
       draws on hover and focus, so it is easy to take. */
    .edge {
      grid-area: panel;
      justify-self: start;
      z-index: 4;
      inline-size: 8px;
      margin-inline-start: -4px;
      cursor: col-resize;
      touch-action: none;
    }

    .edge.start {
      justify-self: end;
      margin-inline: 0 -4px;
    }

    .edge:hover,
    .edge:focus-visible {
      background: linear-gradient(
        to right,
        transparent 3px,
        var(--accent) 3px,
        var(--accent) 5px,
        transparent 5px
      );
      outline: none;
    }

    /* Not where the panel stands over the stage, nor on a phone, which has none. */
    @media (max-width: 44.99em) {
      .edge {
        display: none;
      }
    }

    :global(:where(:root[data-phone])) .edge {
      display: none;
    }
  }
</style>
