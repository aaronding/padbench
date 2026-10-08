<!--
  The tester's one screen (docs/plan.md, The screen), laid out like an app's window rather than a
  long page: the top bar, the stage, the details panel and the status bar, in a grid that fills
  the window with no page scroll, where only the details panel and dialogs scroll inside
  themselves. From 45em the panel is docked beside the stage, at its end or, moved there, at its
  start, its width its own, narrower below 75em, or as its edge was dragged (PanelEdge.svelte), and
  the top bar's button hides it; below 45em is the phone layout, one column with tabs along the
  bottom. A window too short for that, as at 400% zoom, gets the same parts in a page that scrolls,
  as WCAG's reflow rule asks.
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
  import { loadLaterAfterPaint } from '../later.svelte';
  import { PadNames, setPadNames } from '../pad-names.svelte';
  import { PadWrites, setPadWrites } from '../pad-writes.svelte';
  import DetailsPanel from './DetailsPanel.svelte';
  import PanelEdge from './PanelEdge.svelte';
  import PhoneTabs from './PhoneTabs.svelte';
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
  // again as pads come and go, and whenever what names them changes, the models read, a pad
  // answered for, a capture made, or a recording opened with a map.
  $effect(() => {
    void controllers.devices.length;
    void recorded.map;
    named.resolveWith((info) => names.resolve(screen, info, recorded.map));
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
  data-section={screen.section}
  data-models={screen.models ? 'read' : undefined}
>
  <TopBar />
  <Stage />
  <DetailsPanel />
  {#if screen.panelShown}
    <PanelEdge start={screen.panelSide === 'start'} />
  {/if}
  <StatusBar />
  <PhoneTabs />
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

    /* Moved to the stage's start, as an IDE's side panel can be; the phone has no side. */
    @media (min-width: 45em) {
      .screen.panel-start {
        grid-template-columns: var(--panel-width) minmax(0, 1fr);
        grid-template-areas:
          'top top'
          'panel stage'
          'status status';
      }
    }

    /* With the panel hidden, the stage takes its column. */
    .screen.panel-closed {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'top'
        'stage'
        'status';
    }

    /* The phone layout: the drawing, or the drawing made smaller above the details, and the tabs
       that switch between them. The panel's button is not there, so its state does not count. */
    @media (max-width: 44.99em) {
      .screen,
      .screen.panel-closed {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto auto;
        grid-template-areas:
          'top'
          'stage'
          'panel'
          'tabs';
      }

      .screen[data-section='details'] {
        grid-template-rows: auto auto minmax(0, 1fr) auto;
      }
    }
  }
</style>
