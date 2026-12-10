<!--
  The tester's one screen (docs/plan.md, The screen), laid out like an app's window rather than a
  long page: the top bar, the stage, the details panel and the status bar, in a grid that fills the
  window with no page scroll, where only the details panel and dialogs scroll inside themselves. On
  a computer, the app included, and on a tablet, from 45em the panel is docked beside the stage, at
  its end or, moved there, at its start, its width its own, narrower below 75em, or as its edge was
  dragged (PanelEdge.svelte), and the top bar's button hides it; narrower, the stage keeps the
  window's width, and the panel shows over it while the button asks. A window too short for that, as
  at 400% zoom, gets the same parts in a page that scrolls, as WCAG's reflow rule asks, the app's
  title bar staying at its top (TopBar.svelte). A phone's browser, an iPhone's or an Android
  phone's, which static/mode.js marks, has two layouts of its own, with no status bar and no details
  panel, what they hold in the menu at the top bar's end (PhoneMenu.svelte): held upright, one
  column that scrolls as a page, so the browser can tuck its bars away; and held sideways, one
  screen, which it fills, the drawing beside the cards, the page only as tall as the screen is once
  the browser's bars are tucked away, so a swipe tucks them away and nothing is left to scroll.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { asset } from '$app/paths';
  import { getNamedControls } from '$lib/input/control-map';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { HapticAudio } from '$lib/input/haptic-audio.svelte';
  import { getKeyboard } from '$lib/input/keyboard';
  import { getWebHid } from '$lib/input/webhid';
  import Announcer from '../Announcer.svelte';
  import Dialogs from '../dialogs/Dialogs.svelte';
  import { focusHeading, headingId } from '../headings';
  import { KeyboardMode, setKeyboardMode } from '../keyboard-mode.svelte';
  import { laterFailed, laterParts, loadLaterAfterPaint } from '../later.svelte';
  import { PadNames, setPadNames } from '../pad-names.svelte';
  import { PadWrites, setPadWrites } from '../pad-writes.svelte';
  import DetailsPanel from './DetailsPanel.svelte';
  import PanelEdge from './PanelEdge.svelte';
  import { Screen, setScreen } from './screen-state.svelte';
  import Stage from './Stage.svelte';
  import StatusBar from './StatusBar.svelte';
  import TopBar from './TopBar.svelte';

  const controllers = getControllers();
  const screen = new Screen(controllers);
  setScreen(screen);
  const keyboardMode = new KeyboardMode(controllers, getKeyboard(), getEngine());
  setKeyboardMode(keyboardMode);
  const named = getNamedControls();
  const recorded = getRecorded();
  const names = new PadNames();
  setPadNames(names);
  const writes = new PadWrites(getWebHid(), getEngine(), getGamepad(), new HapticAudio());
  setPadWrites(writes);

  onMount(() => {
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

  // The controls a pad's source could only number are named as recognising the pad finds them:
  // again as pads come and go, and whenever what names them changes, the models read, the later
  // parts loaded, which make the guess at a pad no map names, a pad answered for, a capture made,
  // buttons pressed for a guess or a guess set aside, or a recording opened with a map.
  $effect(() => {
    void controllers.devices.length;
    void recorded.map;
    const guesses = laterParts()?.guesses;
    named.resolveWith(
      (info, rest, live) =>
        names.resolve(screen, info, recorded.map) ?? guesses?.name(screen, info, rest, live)
    );
  });

  // Until the models are read and the later parts are in, or either has failed, what loads may
  // yet name a pad nothing names, which padbench.com is told of only then (input/seen.ts): after
  // the naming above, so a pad goes as they name it. Once the screen is gone, as when Help opens
  // before they are in, nothing more will.
  $effect(() => {
    const models = screen.models !== undefined || screen.modelsFailed;
    const later = laterParts() !== undefined || laterFailed();
    controllers.namingPending = !(models && later);
    return () => {
      controllers.namingPending = false;
    };
  });

  // The choice follows the controllers as they come and go, and a pad from one source to the
  // other; a press asked for ends once nothing is left for it to link.
  $effect(() =>
    screen.sync(
      controllers.devices,
      shown,
      (c) => controllers.linkOf(c),
      (c) => controllers.awaitsPress(c)
    )
  );

  // A pad's new reading that takes the place of one gone silent a moment before keeps the screen
  // on the pad, and what was set on it, at once, in the same update as the list: an update between
  // would take the pad's cards away (see Controllers.disconnected).
  $effect(() =>
    controllers.onFollow((from, to) => {
      screen.follow(from, to.id);
      writes.follow(from, to);
    })
  );

  // Focus left on something a pad's switch to its other reading took away, such as the button that
  // asked for it, goes to that reading's heading rather than to the page's start.
  $effect(() => {
    const id = screen.switched;
    if (id === undefined) return;
    void tick().then(() => {
      if (document.activeElement === document.body) focusHeading(headingId(id));
      screen.switched = undefined;
    });
  });

  // Input chooses its controller, unless the chosen one is in use (see Screen.input). Only input
  // runs this, so a controller used before the page read it is not chosen for it.
  $effect(() => {
    const input = controllers.lastInput;
    if (!input) return;
    untrack(() => screen.input(input.device, input.t, shown));
  });
</script>

<div
  class="screen"
  class:panel-closed={!screen.panelShown}
  class:panel-start={screen.panelSide === 'start'}
  class:panel-sized={screen.panelWidth !== undefined}
  style:--panel={screen.panelWidth === undefined ? undefined : `${screen.panelWidth}px`}
  data-models={screen.models ? 'read' : undefined}
>
  <TopBar />
  <Stage />
  <!-- On a phone the details are in its menu instead. -->
  {#if !screen.phone}
    <DetailsPanel />
  {/if}
  {#if screen.panelShown}
    <PanelEdge start={screen.panelSide === 'start'} />
  {/if}
  <StatusBar />
</div>

<Dialogs />
<Announcer />

<style>
  @layer components {
    /* The panel's own width follows the window; dragged, it keeps its width, though never so wide
       that the stage keeps less than 30rem, nor narrower than 16rem. */
    .screen {
      --panel-own: clamp(20rem, 28vw, 26rem);
      --panel-width: var(--panel-own);
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--panel-width);
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'top top'
        'stage panel'
        'status status';
      min-block-size: 100dvh;
    }

    /* A window tall enough holds the screen whole, with no page scroll. */
    @media (min-height: 28em) {
      .screen {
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
        'status status';
    }

    /* With the panel hidden, the stage takes its column. */
    .screen.panel-closed {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'top'
        'stage'
        'status';
    }

    /* Narrower than 45em, the stage keeps the window's width, and the panel, while its button
       shows it, stands over the stage's end, or its start (DetailsPanel.svelte). */
    @media (max-width: 44.99em) {
      :global(:where(:root:not([data-phone]))) .screen,
      :global(:where(:root:not([data-phone]))) .screen.panel-start {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage'
          'status';
      }
    }

    /* A phone held upright: one column, the top bar over the stage, that scrolls as a page. The
       panel's button is not there, so its state does not count. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .screen,
      :global(:where(:root[data-phone])) .screen.panel-closed {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto 1fr;
        grid-template-areas:
          'top'
          'stage';
        block-size: auto;
        overflow: visible;
      }
    }

    /* A phone held sideways: one screen, the stage filling what the top bar leaves, as tall as the
       browser's bars allow; the page as tall as the screen once they are tucked away, so a swipe
       tucks them away, and then nothing is left to scroll. The landing scrolls as a page, as
       upright. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .screen,
      :global(:where(:root[data-phone])) .screen.panel-closed {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas:
          'top'
          'stage';
        block-size: 100dvh;
        overflow: hidden;
        margin-block-end: calc(100lvh - 100dvh);
      }

      :global(:where(:root[data-phone])) .screen:has(:global([data-landing])) {
        grid-template-rows: auto 1fr;
        block-size: auto;
        overflow: visible;
        margin-block-end: 0;
      }
    }
  }
</style>
