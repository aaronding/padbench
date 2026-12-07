<!--
  The top bar, which holds what is about the controllers alone (docs/plan.md, Top bar): the logo
  and the name, a tab for each controller with "+N" and All, and keyboard mode's toggle; on the
  website where the browser has WebHID, "+", which adds a controller the Gamepad API does not list
  (AddController.svelte); once the app's download exists, on the website on Windows, Get the
  Windows app, which reads them better still; then the details panel's button, which All leaves
  out, since it hides the panel. The mode, the language, About and Feedback are in the bottom bar,
  and on a phone, which has none, in the menu at the bar's end (PhoneMenu.svelte).
  In the app it is the window's title bar as well, since the window has no system one: a press on
  its empty space drags the window, a double click maximises or restores it, a right click opens
  the window's menu, and the window's own buttons end it. A divider sets the logo and the name
  apart from what follows of the controllers' own, and goes when nothing does. On a phone the name
  goes while there are tabs, so they have room beside the logo for their brands.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import Brand from '../Brand.svelte';
  import AddController from './AddController.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import ControllerTabs from './ControllerTabs.svelte';
  import PhoneMenu from './PhoneMenu.svelte';
  import { getScreen } from './screen-state.svelte';
  import WindowControls from './WindowControls.svelte';
  import { inApp, menuOnTitleBar, pressOnTitleBar, windowControl } from './window';

  const screen = getScreen();
  /** Whether the details panel stands at the window's left, which the panel's button shows. */
  const panelLeft = $derived(
    (screen.panelSide === 'start') !== (getTextDirection(getLocale()) === 'rtl')
  );
  const controllers = getControllers();

  /** Inside the app, where this bar is the window's title bar. Known once the page runs, since
   * pages are prerendered for the website and the app alike. */
  let app = $state(false);

  /** Whether the app's download exists (milestone 12). Until it does, there is nothing to get, so
   * Get the Windows app is not offered, and its dialog waits. */
  const DOWNLOAD = false;

  /** On the website on Windows, where Get the Windows app is offered. */
  let windows = $state(false);

  /** How many controllers are shown, each once; they have tabs with more than one. */
  const shown = $derived(screen.shownOf(controllers).length);
  const tabbed = $derived(shown > 1);
  /** Whether anything of the controllers' follows the name: their tabs, keyboard mode's toggle,
   * which shows with the debugging details, or "+", where WebHID reads. */
  const divided = $derived(
    tabbed || controllers.details || (!app && controllers.sources.webhid === 'live')
  );

  onMount(() => {
    app = inApp();
    windows = DOWNLOAD && !app && /\bWindows\b/.test(navigator.userAgent);
  });

  function press(event: MouseEvent): void {
    if (!app) return;
    const action = pressOnTitleBar(event);
    if (!action) return;
    // No text selection starts from dragging the window.
    event.preventDefault();
    void windowControl(action);
  }
</script>

<!-- Dragging the window by its title bar, and its menu on a right click, are the system's pointer
     gestures; from the keyboard the system's own shortcuts move and size the window, and the bar's
     buttons are reached by Tab. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="top" onmousedown={press} oncontextmenu={menuOnTitleBar}>
  <Brand short={tabbed} on={shown > 0} />
  {#if divided}
    <span class="divider" aria-hidden="true"></span>
  {/if}
  <!-- The tabs take the bar's free width, with keyboard mode's toggle at their end; then "+". -->
  <ControllerTabs />
  {#if !app}
    <AddController labelled={shown === 0 || !screen.phone} />
  {/if}
  {#if windows}
    <button type="button" class="get-app" aria-haspopup="dialog" onclick={() => openDialog('app')}>
      <Icon name="download" />
      <span class="long">{m.get_app()}</span>
      <span class="short">{m.get_app_short()}</span>
    </button>
  {/if}
  {#if screen.detailed}
    <button
      type="button"
      class="icon-button panel-button"
      aria-label={m.details_panel()}
      title={m.details_panel()}
      aria-expanded={screen.panelShown}
      aria-controls="details"
      onclick={() => screen.showPanel(!screen.panelShown)}
    >
      <Icon name={panelLeft ? 'panel-left' : 'panel'} />
    </button>
  {/if}
  <PhoneMenu />
  {#if app}
    <WindowControls />
  {/if}
</header>

<style>
  @layer components {
    /* What places the phone's menu, which opens across it. */
    .top {
      grid-area: top;
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 48px;
      /* The bar's side margin, which the window's buttons reach past to sit at its very edge. */
      --gutter: 12px;
      padding-inline: var(--gutter);
      background: var(--bar);
      border-block-end: 1px solid var(--border-subtle);
      user-select: none;
    }

    /* The wordmark stands apart from the tabs, which are the pads'. */
    .divider {
      flex: none;
      inline-size: 1px;
      block-size: 24px;
      margin-inline: 6px;
      background: var(--border-subtle);
    }

    /* Pressed while the panel shows, as a toggle is. */
    .panel-button[aria-expanded='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    /* Get the Windows app: the bar's one main button, filled from the accent to the violet. */
    .get-app {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 12px;
      border-color: transparent;
      background: linear-gradient(100deg, var(--fill-start), var(--fill-middle), var(--fill-end));
      box-shadow: 0 0 18px var(--accent-glow);
      color: var(--on-accent);
      font-weight: 600;
      white-space: nowrap;
    }

    .get-app:hover {
      background: linear-gradient(100deg, var(--fill-start), var(--fill-start), var(--fill-end));
    }

    .get-app .short {
      display: none;
    }

    @media (max-width: 74.99em) {
      .get-app .long {
        display: none;
      }

      .get-app .short {
        display: inline;
      }
    }

    :global(:where(:root[data-phone])) .top {
      gap: 6px;
      --gutter: 8px;
    }

    /* Not on a phone, which cannot run it; nor the panel's button, since the menu at the bar's
       end opens the details there. */
    :global(:where(:root[data-phone])) .get-app,
    :global(:where(:root[data-phone])) .panel-button {
      display: none;
    }

    :global(:where(:root[data-phone])) .divider {
      margin-inline: 2px;
    }

    /* In the app, a window too short for the screen scrolls as a page (Screen.svelte), and the
       bar, its title bar, stays at the window's top, so its buttons are always at hand. */
    @media (max-height: 27.99em) {
      :global(:root[data-app]) .top {
        position: sticky;
        inset-block-start: 0;
        z-index: 6;
      }
    }

    /* On a phone held sideways, a little lower, so the stage keeps more of the screen's height. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .top {
        min-block-size: 40px;
      }
    }
  }
</style>
