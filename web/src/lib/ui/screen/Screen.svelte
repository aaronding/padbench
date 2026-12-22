<!--
  The tester's screen (docs/plan.md, The screen):
  - Inside the desktop app (`:root[data-app]`) or in Focus mode (`.focus`), a locked 100dvh app
    window (`TopBar`, `Stage`, docked `DetailsPanel`, compact `StatusBar`) with no page scroll.
  - On the website (`/` and `/polling-rate-test`), a scrollable website layout: sticky `TopBar`,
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
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import Announcer from '../Announcer.svelte';
  import Icon from '../Icon.svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from '../headings';
  import { KeyboardMode, setKeyboardMode } from '../keyboard-mode.svelte';
  import HomeContent from '../landing/HomeContent.svelte';
  import WebFooter from '../landing/WebFooter.svelte';
  import { PadNames, setPadNames } from '../pad-names.svelte';
  import { PadWrites, setPadWrites } from '../pad-writes.svelte';
  import ControllerTabs from './ControllerTabs.svelte';
  import TopBar from './TopBar.svelte';
  import StatusBar from './StatusBar.svelte';
  import DetailsPanel from './DetailsPanel.svelte';
  import Notices from './Notices.svelte';
  import PanelEdge from './PanelEdge.svelte';
  import { Screen, setScreen, type TesterView } from './screen-state.svelte';
  import Stage from './Stage.svelte';
  import { inApp } from './window';
  import Dialogs from '../dialogs/Dialogs.svelte';
  import { setLaterAccess } from '../later-context';
  import { laterFailed, laterParts, loadLater, loadLaterAfterPaint } from '../later.svelte';

  let { view = 'home', children }: { view?: TesterView; children?: Snippet } = $props();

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

  let app = $state(false);

  onMount(() => {
    app = inApp();
    screen.restore();
    keyboardMode.restore();
    names.restore();
    void screen.load(asset('/models.json'));
    // What only a pad shows, and the dialogs but About and Privacy, once the landing has painted.
    loadLaterAfterPaint();
    // The lights and trigger effects the stage's panels set are put back as the page is hidden,
    // and as it is closed, as far as a closing page can still write.
    const putBack = () => writes.putBackAll();
    const hidden = () => document.visibilityState === 'hidden' && putBack();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', putBack);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', putBack);
    };
  });

  /** The controllers shown: each pad once, through the source chosen for it. */
  const shown = $derived(screen.shownOf(controllers));
  const connected = $derived(shown.length > 0);
  const panelLeft = $derived(
    (screen.panelSide === 'start') !== (getTextDirection(getLocale()) === 'rtl')
  );
  /** Whether the screen locks to 100dvh with no below-the-fold content: only in Focus mode on the
   * website's home view (and always inside the desktop app via :root[data-app]). Otherwise
   * connected pads keep the same website shell (header, guide/FAQ section and footer) and replace
   * only the workbench. */
  const locked = $derived(screen.focusMode && view === 'home');

  // Exit Focus mode automatically when all controllers disconnect or when navigating away from /
  // to a taller dedicated tool page such as /polling-rate-test.
  $effect(() => {
    if ((!connected || view !== 'home') && screen.focusMode) screen.focusMode = false;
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
      if (document.activeElement === document.body) focusHeading(headingId(id));
      screen.switched = undefined;
    });
  });

  $effect(() => {
    const input = controllers.lastInput;
    if (!input) return;
    untrack(() => screen.input(input.device, input.t, shown));
  });
</script>

<div
  class="screen"
  class:connected
  class:locked
  class:tool-route={view !== 'home'}
  class:panel-closed={!screen.panelShown || view !== 'home'}
  class:panel-start={screen.panelSide === 'start'}
  class:panel-sized={screen.panelWidth !== undefined}
  style:--panel={screen.panelWidth === undefined ? undefined : `${screen.panelWidth}px`}
  data-models={screen.models ? 'read' : undefined}
>
  <TopBar />
  {#if view === 'home'}
    <div class="workbench-shell">
      {#if connected && !app}
        <h1 class="visually-hidden">{m.site_home_h1()}</h1>
      {/if}
      <div class="workbench">
        <!-- Workbench control bar on the website when connected (keeps the main site header steady):
             holds Pad 1–4 tabs, Details panel toggle, and Focus mode button. -->
        {#if connected && !locked && !screen.phone}
          <div class="wb-bar">
            {#if shown.length > 1 || controllers.details}
              <ControllerTabs />
            {:else}
              <span class="wb-live">
                <span class="wb-dot" aria-hidden="true"></span>
                {m.drift_ui_connected()}
              </span>
              <span class="wb-spacer"></span>
            {/if}
            {#if screen.detailed}
              <button
                type="button"
                class="icon-button wb-btn"
                aria-label={m.details_panel()}
                title={m.details_panel()}
                aria-expanded={screen.panelShown}
                aria-controls="details"
                onclick={() => screen.showPanel(!screen.panelShown)}
              >
                <Icon name={panelLeft ? 'panel-left' : 'panel'} />
              </button>
            {/if}
            <button
              type="button"
              class="icon-button wb-btn"
              aria-pressed={screen.focusMode}
              aria-label={m.focus_enter()}
              title={m.focus_enter()}
              data-focus-toggle
              onclick={() => (screen.focusMode = true)}
            >
              <Icon name="fullscreen" />
            </button>
          </div>
        {/if}
        <Stage />
        <!-- On a phone the details are in its menu instead. -->
        {#if !screen.phone}
          <DetailsPanel />
        {/if}
        {#if screen.panelShown}
          <PanelEdge start={screen.panelSide === 'start'} />
        {/if}
      </div>
    </div>
    {#if !locked}
      <div class="below">
        <HomeContent />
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

<Dialogs />
<Announcer />

<style>
  @layer components {
    /* Default website layout (disconnected home & tool pages): natural scrollable page with sticky
       top bar, workbench row, and below-the-fold editorial content. The 30px status bar is
       app-only (:root[data-app]). */
    .screen {
      --panel-own: clamp(20rem, 28vw, 26rem);
      --panel-width: var(--panel-own);
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--panel-width);
      grid-template-rows: auto auto auto;
      grid-template-areas:
        'top top'
        'stage panel'
        'below below';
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

    /* Inside the desktop app, and on a phone while a pad is connected, hide below-the-fold SEO
       content so the app window and mobile live tester keep their clean single-focus layout. */
    :global(:root[data-app]) .below,
    :global(:root[data-phone]) .screen.connected .below {
      display: none;
    }

    /* Transparent wrapper in disconnected, Focus mode, desktop app, and phone modes so Stage and
       DetailsPanel stay direct grid children of .screen. */
    .workbench-shell,
    .workbench {
      display: contents;
    }

    /* On the website when a controller connects on / (outside Focus mode and phones), frame the
       classic live tester (Stage + DetailsPanel + PanelEdge) inside the exact same 84rem / 20px
       centered page column as the disconnected workbench, header, guide/FAQ and footer. */
    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route) {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto auto;
      grid-template-areas:
        'top'
        'stage'
        'below';
    }

    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route)
      .workbench-shell {
      grid-area: stage;
      display: block;
      inline-size: 100%;
      padding-block: 16px 20px;
      padding-inline: 20px;
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
    }

    .wb-bar {
      grid-area: bar;
      display: flex;
      align-items: center;
      gap: 8px;
      min-block-size: 40px;
      padding-inline: 12px;
      background: var(--bar);
      border-block-end: 1px solid var(--border-subtle);
      user-select: none;
    }

    :global(:root[data-app]) .wb-bar {
      display: none;
    }

    .wb-live {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--good);
    }

    .wb-dot {
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--good);
    }

    .wb-spacer {
      flex: 1;
    }

    .wb-btn {
      block-size: 30px;
      inline-size: 30px;
      min-block-size: 30px;
    }

    .wb-btn[aria-expanded='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route)
      .workbench {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--panel-width);
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        'bar bar'
        'stage panel';
      inline-size: 100%;
      max-inline-size: calc(84rem - 40px);
      margin-inline: auto;
      block-size: max(36rem, calc(100dvh - 84px));
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      overflow: hidden;
    }

    /* Let trackpad/wheel scrolling inside the framed web workbench chain smoothly out to the
       scrollable page below (instead of trapping two-finger scrolls on macOS Chrome). */
    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route)
      .workbench
      :global(:is(.stage, .panel .body)) {
      overscroll-behavior: auto;
    }

    @media (min-width: 45em) {
      :global(:root:not([data-app]):not([data-phone]))
        .screen.connected:not(.locked):not(.tool-route).panel-start
        .workbench {
        grid-template-columns: var(--panel-width) minmax(0, 1fr);
        grid-template-areas:
          'bar bar'
          'panel stage';
      }
    }

    :global(:root:not([data-app]):not([data-phone]))
      .screen.connected:not(.locked):not(.tool-route).panel-closed
      .workbench {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'bar'
        'stage';
    }

    @media (max-width: 44.99em) {
      :global(:root:not([data-app]):not([data-phone]))
        .screen.connected:not(.locked):not(.tool-route)
        .workbench-shell {
        padding: 0;
      }

      :global(:root:not([data-app]):not([data-phone]))
        .screen.connected:not(.locked):not(.tool-route)
        .workbench {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'bar'
          'stage';
        max-inline-size: none;
        border: 0;
      }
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
        --panel-own: clamp(17rem, 34vw, 22rem);
      }
    }

    .screen.panel-sized {
      --panel-width: clamp(16rem, var(--panel), calc(100vw - 30rem));
    }

    /* Moved to the stage's start, as an IDE's side panel can be; a phone has no panel. */
    :global(:where(:root:not([data-phone]))) .screen.panel-start {
      grid-template-columns: var(--panel-width) minmax(0, 1fr);
      grid-template-areas:
        'top top'
        'panel stage'
        'below below';
    }

    .screen.locked.panel-start {
      grid-template-areas:
        'top top'
        'panel stage';
    }

    :global(:root[data-app]) .screen.panel-start {
      grid-template-areas:
        'top top'
        'panel stage'
        'status status';
    }

    /* With the panel hidden, the stage takes its column. */
    .screen.panel-closed {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'top'
        'stage'
        'below';
    }

    .screen.locked.panel-closed,
    .screen.tool-route {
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
      :global(:where(:root:not([data-phone]))) .screen,
      :global(:where(:root:not([data-phone]))) .screen.panel-start {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage'
          'below';
      }

      .screen.locked,
      .screen.locked.panel-start {
        grid-template-areas:
          'top'
          'stage';
      }

      :global(:root[data-app]) .screen,
      :global(:root[data-app]) .screen.panel-start {
        grid-template-areas:
          'top'
          'stage'
          'status';
      }
    }

    /* A phone held upright: one column, scrolling naturally as a page. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .screen,
      :global(:where(:root[data-phone])) .screen.locked,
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

      :global(:where(:root[data-phone])) .screen.locked,
      :global(:where(:root[data-phone])) .screen.connected {
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage';
      }
    }

    /* A phone held sideways: connected home tester fills one screen; disconnected landing and
       dedicated tool routes (/polling-rate-test) stay scrollable so taller workbenches never clip. */
    @media (orientation: landscape) {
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
