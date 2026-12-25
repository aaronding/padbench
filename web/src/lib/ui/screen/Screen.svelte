<!--
  The tester's screen (docs/plan.md, The screen):
  - Inside the desktop app (`:root[data-app]`) or in Focus mode (`.focus`), a locked 100dvh app
    window (`TopBar`, `Stage`, docked `DetailsPanel`, compact `StatusBar`) with no page scroll.
  - On the website (`/` and `/polling-rate-test`), a scrollable website layout: `TopBar`,
    above-the-fold workbench (or framed live tester when a pad connects on `/`), below-the-fold
    SEO technical reference & FAQ, and 1-line `WebFooter`.
  - On phones (`:root[data-phone]`), preserves the portrait-scroll and landscape-fit layouts with
    `PhoneMenu` holding details and navigation.
-->
<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { asset } from '$app/paths';
  import { getNamedControls } from '$lib/input/control-map';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { HapticAudio } from '$lib/input/haptic-audio.svelte';
  import { getKeyboard } from '$lib/input/keyboard';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import Announcer from '../Announcer.svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from '../headings';
  import { KeyboardMode, setKeyboardMode } from '../keyboard-mode.svelte';
  import HomeContent from '../landing/HomeContent.svelte';
  import WebFooter from '../landing/WebFooter.svelte';
  import { PadNames, setPadNames } from '../pad-names.svelte';
  import { PadWrites, setPadWrites } from '../pad-writes.svelte';
  import TopBar from './TopBar.svelte';
  import StatusBar from './StatusBar.svelte';
  import DetailsPanel from './DetailsPanel.svelte';
  import Notices from './Notices.svelte';
  import PanelEdge from './PanelEdge.svelte';
  import { Screen, setScreen, type TesterView } from './screen-state.svelte';
  import Stage from './Stage.svelte';
  import Dialogs from '../dialogs/Dialogs.svelte';
  import { setLaterAccess } from '../later-context';
  import { laterFailed, laterParts, loadLater, loadLaterAfterPaint } from '../later.svelte';

  let {
    view = 'home',
    dialogRoute = false,
    children
  }: { view?: TesterView; dialogRoute?: boolean; children?: Snippet } = $props();

  const controllers = getControllers();
  const screen = new Screen(controllers);
  setScreen(screen);
  setLaterAccess({ parts: laterParts, load: loadLater });
  const keyboardMode = new KeyboardMode(controllers, getKeyboard(), getEngine());
  setKeyboardMode(keyboardMode);
  const named = getNamedControls();
  const recorded = getRecorded();
  const names = new PadNames();
  setPadNames(names);
  const writes = new PadWrites(getWebHid(), getEngine(), getGamepad(), new HapticAudio());
  setPadWrites(writes);

  $effect.pre(() => {
    screen.view = view;
  });

  let lastFocused: Element | null = null;

  onMount(() => {
    screen.restore();
    keyboardMode.restore();
    names.restore();
    void screen.load(asset('/models.json'));
    // What only a pad shows, and the dialogs but About and Privacy, once the landing has painted.
    loadLaterAfterPaint();
    // Track the last element focused inside the page so source switches only rescue focus when a
    // focused control was actually unmounted, never on fresh load when a pad wakes via a trigger.
    const trackFocus = (event: FocusEvent) => {
      lastFocused = event.target instanceof Element ? event.target : null;
    };
    window.addEventListener('focusin', trackFocus);
    // The lights and trigger effects the stage's panels set are put back as the page is hidden,
    // and as it is closed, as far as a closing page can still write.
    const putBack = () => writes.putBackAll();
    const hidden = () => document.visibilityState === 'hidden' && putBack();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', putBack);
    return () => {
      window.removeEventListener('focusin', trackFocus);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', putBack);
    };
  });

  /** The controllers shown: each pad once, through the source chosen for it. */
  const shown = $derived(screen.shownOf(controllers));
  const connected = $derived(shown.length > 0);
  /** Whether the screen locks to 100dvh with no below-the-fold content: only in Focus mode on the
   * website's home view (and always inside the desktop app via :root[data-app]). Otherwise
   * connected pads keep the same website shell (header, guide/FAQ section and footer) and replace
   * only the workbench. */
  const locked = $derived(screen.focusMode && view === 'home');

  // Exit Focus mode automatically when all controllers disconnect or when navigating away from /
  // to a taller dedicated tool page such as /polling-rate-test.
  $effect(() => {
    if ((!connected || view !== 'home') && screen.focusMode) screen.setFocusMode(false);
  });

  // The controls a pad's source could only number are named as recognising the pad finds them.
  $effect(() => {
    void controllers.devices.length;
    void recorded.map;
    const guesses = laterParts()?.guesses;
    named.resolveWith(
      (info, rest, live) =>
        names.resolve(screen, info, recorded.map) ?? guesses?.name(screen, info, rest, live)
    );
  });

  $effect(() => {
    const models = screen.models !== undefined || screen.modelsFailed;
    const later = laterParts() !== undefined || laterFailed();
    controllers.namingPending = !(models && later);
    return () => {
      controllers.namingPending = false;
    };
  });

  $effect(() =>
    screen.sync(
      controllers.devices,
      shown,
      (c) => controllers.linkOf(c),
      (c) => controllers.awaitsPress(c)
    )
  );

  $effect(() =>
    controllers.onFollow((from, to) => {
      screen.follow(from, to.id);
      writes.follow(from, to);
    })
  );

  $effect(() => {
    const id = screen.switched;
    if (id === undefined) return;
    void tick().then(() => {
      if (
        document.activeElement === document.body &&
        lastFocused !== null &&
        lastFocused !== document.body &&
        !lastFocused.isConnected
      ) {
        focusHeading(headingId(id));
      }
      screen.switched = undefined;
    });
  });

  $effect(() => {
    const input = controllers.lastInput;
    if (!input) return;
    untrack(() => screen.input(input.device, input.t, shown));
  });

  // Keep the narrow-window fixed Raw drawer anchored below the workbench .sub-bar while .sub-bar
  // is on screen so its Raw toggle button stays uncovered and clickable to close the drawer.
  let drawerTop = $state(0);
  $effect(() => {
    if (!screen.panelShown || locked || view !== 'home' || screen.phone) {
      drawerTop = 0;
      return;
    }
    const updateTop = () => {
      const bar = document.querySelector('#stage .sub-bar');
      drawerTop = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0;
    };
    updateTop();
    const ro = new ResizeObserver(updateTop);
    const stageEl = document.getElementById('stage');
    if (stageEl) ro.observe(stageEl);
    window.addEventListener('scroll', updateTop, { passive: true });
    window.addEventListener('resize', updateTop);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', updateTop);
      window.removeEventListener('resize', updateTop);
    };
  });
</script>

<div
  class="screen"
  class:connected
  class:locked
  class:tool-route={view !== 'home'}
  class:panel-closed={!screen.panelShown || view !== 'home'}
  class:panel-sized={screen.panelWidth !== undefined}
  style:--panel={screen.panelWidth === undefined ? undefined : `${screen.panelWidth}px`}
  style:--drawer-top="{drawerTop}px"
  data-models={screen.models ? 'read' : undefined}
>
  <TopBar />
  {#if view === 'home'}
    <Stage homeHeading={!dialogRoute} />
    <!-- On a phone the details are in its menu instead. -->
    {#if !screen.phone}
      <DetailsPanel />
    {/if}
    {#if screen.panelShown}
      <PanelEdge />
    {/if}
    {#if !locked}
      <div class="below">
        {#if !dialogRoute}
          <HomeContent />
        {/if}
        <WebFooter />
      </div>
    {/if}
  {:else}
    <main class="tool-main" id="stage" aria-labelledby={CONTROLLERS_HEADING}>
      <h2 id={CONTROLLERS_HEADING} class="visually-hidden" tabindex="-1">
        {m.controllers_heading()}
      </h2>
      {@render children?.()}
      <div class="tool-notices">
        <Notices />
      </div>
    </main>
  {/if}
  <StatusBar />
</div>

{#if view === 'home'}
  {@render children?.()}
{/if}

<Dialogs standalone={dialogRoute} />
<Announcer />

<style>
  @layer components {
    /* Default website layout (disconnected home & tool pages): natural scrollable page with
       top bar, workbench row, and below-the-fold editorial content. The 30px status bar is
       app-only (:root[data-app]). */
    .screen {
      --panel-own: clamp(18rem, 22vw, 23rem);
      --panel-max: min(36rem, calc(100vw - 30rem));
      --panel-width: var(--panel-own);
      --panel-live: var(--panel-width);
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--panel-width);
      grid-template-rows: auto auto auto;
      grid-template-areas:
        'top top'
        'stage panel'
        'below panel';
      min-block-size: 100dvh;
    }

    .below {
      grid-area: below;
      background: var(--bg);
      border-block-start: 1px solid var(--border-faint);
    }

    .tool-main {
      grid-area: stage;
      position: relative;
      display: grid;
      align-content: start;
      min-inline-size: 0;
      min-block-size: 0;
    }

    .tool-notices {
      position: fixed;
      inset-block-end: 16px;
      inset-inline: 16px;
      display: grid;
      justify-items: center;
      pointer-events: none;
      z-index: 5;
    }

    .tool-notices > :global(*) {
      pointer-events: auto;
    }

    /* Inside the desktop app hide all below-the-fold website content; on a phone while a pad is
       connected, hide only the long SEO guide so the 1-line WebFooter (About, Privacy, Feedback)
       stays reachable at the bottom in portrait without duplicating those links in the hamburger. */
    :global(:root[data-app]) .below,
    :global(:root[data-phone]) .screen.connected .below > :global([data-seo-content]) {
      display: none;
    }

    :global(:root[data-phone]) .screen.connected .below {
      border-block-start: 0;
    }

    /* Sticky Raw details panel beside the scrollable website workbench & editorial content when
       toggled open on / (`below panel` keeps editorial cards inside column 1 so nothing overlaps). */
    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route)
      > :global(#details.panel) {
      position: sticky;
      inset-block-start: 0;
      align-self: start;
      block-size: 100dvh;
      max-block-size: 100dvh;
      z-index: 4;
    }

    @media (max-width: 44.99em) {
      :global(:root:not([data-app]):not([data-phone]))
        .screen.connected:not(.locked):not(.tool-route)
        > :global(#details.panel) {
        position: fixed;
        inset-block: var(--drawer-top, 160px) 0;
        inset-inline-end: 0;
        align-self: auto;
        justify-self: auto;
        block-size: auto;
        max-block-size: none;
        border-block-start: 1px solid var(--border-subtle);
        z-index: 20;
      }
    }

    /* Let trackpad/wheel scrolling inside the website workbench chain smoothly out to the
       scrollable page below. */
    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route)
      :global(:is(.stage, #details.panel .body)) {
      overscroll-behavior: auto;
    }

    /* Focus mode on web: locked 100dvh window with no page scroll and no bottom status bar.
       Inside the desktop app (:root[data-app]), include the 30px status bar. */
    .screen.locked {
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        'top top'
        'stage panel';
    }

    :global(:root[data-app]) .screen {
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'top top'
        'stage panel'
        'status status';
    }

    @media (min-height: 28em) {
      :global(:root[data-app]) .screen,
      .screen.locked {
        block-size: 100dvh;
        overflow: hidden;
      }
    }

    /* Narrower, the panel stays docked beside the stage, only narrower too. */
    @media (max-width: 74.99em) {
      .screen {
        --panel-own: clamp(17rem, 24vw, 20.5rem);
      }
    }

    .screen.panel-sized {
      --panel-width: clamp(16rem, var(--panel), var(--panel-max));
    }

    /* With the panel hidden, the stage takes its column. */
    .screen.panel-closed {
      --panel-live: 0px;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'top'
        'stage'
        'below';
    }

    .screen.locked.panel-closed,
    .screen.tool-route {
      --panel-live: 0px;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        'top'
        'stage';
    }

    :global(:root[data-app]) .screen.panel-closed {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'top'
        'stage'
        'status';
    }

    /* Narrower than 45em, the stage keeps the window's width, and the panel stands over it. */
    @media (max-width: 44.99em) {
      :global(:where(:root:not([data-phone]))) .screen {
        --panel-live: 0px;
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage'
          'below';
      }

      .screen.locked {
        grid-template-areas:
          'top'
          'stage';
      }

      :global(:root[data-app]) .screen {
        grid-template-areas:
          'top'
          'stage'
          'status';
      }
    }

    :global(:where(:root[data-phone])) .screen {
      --panel-live: 0px;
    }

    /* A phone held upright: one column, scrolling naturally as a page, with WebFooter at bottom. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .screen,
      :global(:where(:root[data-phone])) .screen.connected,
      :global(:where(:root[data-phone])) .screen.panel-closed {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
        grid-template-areas:
          'top'
          'stage'
          'below';
        block-size: auto;
        overflow: visible;
      }

      :global(:where(:root[data-phone])) .screen.locked {
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage';
        block-size: auto;
        overflow: visible;
      }
    }

    /* A phone held sideways: connected home tester fills one screen; disconnected landing and
       dedicated tool routes (/polling-rate-test) stay scrollable so taller workbenches never clip. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .screen.connected:not(.tool-route) .below {
        display: none;
      }

      :global(:where(:root[data-phone])) .screen.locked,
      :global(:where(:root[data-phone])) .screen.locked.panel-closed,
      :global(:where(:root[data-phone])) .screen.connected:not(.tool-route),
      :global(:where(:root[data-phone])) .screen.connected:not(.tool-route).panel-closed {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage';
        block-size: 100dvh;
        overflow: hidden;
        margin-block-end: calc(100lvh - 100dvh);
      }

      :global(:where(:root[data-phone])) .screen:not(.locked):not(.connected),
      :global(:where(:root[data-phone])) .screen.tool-route {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto;
        grid-template-areas:
          'top'
          'stage'
          'below';
        block-size: auto;
        overflow: visible;
        margin-block-end: 0;
      }
    }
  }
</style>
