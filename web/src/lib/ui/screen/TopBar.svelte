<!--
  The top bar: the logo and the name, a tab for each controller with "+N" and All, keyboard mode's
  toggle, and Settings, which on a phone is a menu with Feedback, About and Privacy too
  (docs/plan.md, Top bar). In the app it is the window's title bar as well, since the window has
  no system one: a press on its empty space drags the window, a double click maximises or
  restores it, and the window's own buttons end it. On a phone the logo stands alone and the tabs
  become a picker.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Brand from '../Brand.svelte';
  import Icon from '../Icon.svelte';
  import KeyboardToggle from '../KeyboardToggle.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import ControllerTabs from './ControllerTabs.svelte';
  import Menu from './Menu.svelte';
  import WindowControls from './WindowControls.svelte';
  import { inApp, pressOnTitleBar, windowControl } from './window';

  /** Inside the app, where this bar is the window's title bar. Known once the page runs, since
   * pages are prerendered for the website and the app alike. */
  let app = $state(false);

  const PHONE_MENU = [
    ['settings', m.settings],
    ['feedback', m.feedback],
    ['about', m.about],
    ['privacy', m.privacy_title]
  ] as const;

  onMount(() => {
    app = inApp();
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
  <button
    type="button"
    class="icon-button settings"
    aria-label={m.settings()}
    title={m.settings()}
    onclick={() => openDialog('settings')}
  >
    <Icon name="gear" />
  </button>
  <!-- On a phone the status bar is hidden, so its About, Privacy and Feedback join Settings here. -->
  <div class="phone-menu">
    <Menu class="icon-button" label={m.menu()} end>
      {#snippet button()}
        <Icon name="menu" />
      {/snippet}
      {#snippet items(done)}
        {#each PHONE_MENU as [dialog, text] (dialog)}
          <li>
            <button type="button" onclick={() => (done(), openDialog(dialog))}>{text()}</button>
          </li>
        {/each}
      {/snippet}
    </Menu>
  </div>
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

    .phone-menu {
      display: none;
      align-self: stretch;
    }

    @media (max-width: 44.99em) {
      .top {
        gap: 6px;
        --gutter: 8px;
      }

      .settings {
        display: none;
      }

      .phone-menu {
        display: flex;
      }
    }
  }
</style>
