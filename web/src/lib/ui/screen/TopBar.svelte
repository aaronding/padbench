<!--
  The top bar, which holds what is about the controllers alone (docs/plan.md, Top bar): the logo
  and the name, a tab for each controller with "+N" and All, keyboard mode's toggle, and on the
  website on Windows, Get the Windows app, which reads them better still. The mode, the language,
  About and Feedback are in the bottom bar. In the app it is the window's title bar as well,
  since the window has no system one: a press on its empty space drags the window, a double click
  maximises or restores it, and the window's own buttons end it. On a phone the logo stands alone
  and the tabs become a picker.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Brand from '../Brand.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import KeyboardToggle from '../KeyboardToggle.svelte';
  import ControllerTabs from './ControllerTabs.svelte';
  import WindowControls from './WindowControls.svelte';
  import { inApp, pressOnTitleBar, windowControl } from './window';

  /** Inside the app, where this bar is the window's title bar. Known once the page runs, since
   * pages are prerendered for the website and the app alike. */
  let app = $state(false);

  /** On the website on Windows, where Get the Windows app is offered. */
  let windows = $state(false);

  onMount(() => {
    app = inApp();
    windows = !app && /\bWindows\b/.test(navigator.userAgent);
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

<!-- Dragging the window by its title bar is the system's pointer gesture; from the keyboard the
     system's own shortcuts move and size the window, and the bar's buttons are reached by Tab. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="top" onmousedown={press}>
  <Brand />
  <ControllerTabs />
  <KeyboardToggle />
  <span class="spacer"></span>
  {#if windows}
    <button type="button" class="get-app" aria-haspopup="dialog" onclick={() => openDialog('app')}>
      <Icon name="download" />
      <span class="long">{m.get_app()}</span>
      <span class="short">{m.get_app_short()}</span>
    </button>
  {/if}
  {#if app}
    <WindowControls />
  {/if}
</header>

<style>
  @layer components {
    .top {
      grid-area: top;
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 48px;
      /* The bar's side margin, which the window's buttons reach past to sit at its very edge. */
      --gutter: 12px;
      padding-inline: var(--gutter);
      background: var(--surface);
      border-block-end: 1px solid var(--border-subtle);
      user-select: none;
    }

    .spacer {
      flex: 1;
      align-self: stretch;
    }

    /* Get the Windows app: a standing accent button, as the notice's action is. */
    .get-app {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 12px;
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
      white-space: nowrap;
    }

    .get-app:hover {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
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

    @media (max-width: 44.99em) {
      .top {
        gap: 6px;
        --gutter: 8px;
      }

      /* Not on a phone, which cannot run it. */
      .get-app {
        display: none;
      }
    }
  }
</style>
