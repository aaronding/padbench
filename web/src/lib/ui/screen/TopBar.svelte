<!--
  The top bar (docs/plan.md, Top bar):
  - On the website (outside Focus mode and phones), stays 100% consistent before and after a
    controller connects: brand link, top-level navigation (Tester, Polling rate, Games, Help on
    desktop; compact active-page dropdown below 58em on desktop), "+ Add a controller" where WebHID
    is available, single-icon theme toggle, and language picker. When a controller connects on /,
    its Pad 1–4 tabs, Details toggle, and Focus button live in the framed workbench's own top bar
    (Screen.svelte) so the website header never shifts.
  - Inside the desktop app (`:root[data-app]`), Focus mode, or on a phone, holds ControllerTabs,
    Games (in the app and Focus mode), Details panel button / Exit focus / PhoneMenu, and
    WindowControls.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { unreviewed } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Brand from '../Brand.svelte';
  import AddController from './AddController.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import KeyboardToggle from '../KeyboardToggle.svelte';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import ControllerTabs from './ControllerTabs.svelte';
  import Menu from './Menu.svelte';
  import PhoneMenu from './PhoneMenu.svelte';
  import TestsMenu from './TestsMenu.svelte';
  import { getScreen, type TesterView } from './screen-state.svelte';
  import WindowControls from './WindowControls.svelte';
  import { inApp, intoHelp, menuOnTitleBar, pressOnTitleBar, windowControl } from './window';

  const screen = getScreen();
  const controllers = getControllers();

  /** Inside the app, where this bar is the window's title bar. */
  let app = $state(false);
  const DOWNLOAD = false;
  let windows = $state(false);

  const shown = $derived(screen.shownOf(controllers).length);
  const connected = $derived(shown > 0);
  const tabbed = $derived(shown > 1);
  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const gamePad = $derived(
    chosen && !screen.all && (chosen.info.buttons.length > 0 || chosen.info.axes.length > 0)
      ? chosen.info
      : undefined
  );
  /** Whether the bar acts as the full-screen app/focus/phone bar (holding controller tabs directly)
   * rather than the steady website header. */
  const appBar = $derived(app || screen.focusMode || screen.phone);
  const divided = $derived(
    !appBar ||
      tabbed ||
      controllers.details ||
      (!app && !screen.phone && controllers.sources.webhid === 'live')
  );

  const toolLinks: readonly {
    view: TesterView;
    href: string;
    label: () => string;
  }[] = [
    { view: 'home', href: '/', label: m.nav_tester },
    { view: 'polling', href: '/polling-rate-test', label: m.nav_polling },
    { view: 'drift', href: '/stick-drift-test', label: m.nav_drift }
  ];

  const currentToolLabel = $derived(
    (toolLinks.find((item) => item.view === screen.view) ?? toolLinks[0]).label()
  );

  onMount(() => {
    app = inApp();
    windows = DOWNLOAD && !app && /\bWindows\b/.test(navigator.userAgent);
  });

  function press(event: MouseEvent): void {
    if (!app) return;
    const action = pressOnTitleBar(event);
    if (!action) return;
    event.preventDefault();
    void windowControl(action);
  }

  function go(path: string, done: () => void): void {
    done();
    void goto(resolve(localizeHref(path) as Pathname));
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header
  class="top"
  class:connected
  class:focus={screen.focusMode}
  onmousedown={press}
  oncontextmenu={menuOnTitleBar}
>
  <div class="bar-inner">
    <Brand short={appBar && tabbed} on={connected} heading={app} link={!app} />
    {#if divided}
      <span class="divider" class:app-divider={!tabbed && !controllers.details} aria-hidden="true"
      ></span>
    {/if}

    <!-- Steady website navigation: stays identical whether disconnected or connected. On phones,
         page links live in PhoneMenu so the top bar keeps only the brand, tabs, and hamburger. -->
    {#if !screen.focusMode && !screen.phone}
      <div class="mobile-switcher web-only">
        <Menu class="switcher-trigger" label={m.nav_label()} data-mobile-nav="">
          {#snippet button()}
            <span>{currentToolLabel}</span>
            <span class="caret" aria-hidden="true">▾</span>
          {/snippet}
          {#snippet items(done)}
            {#each toolLinks as item (item.href)}
              <li>
                <button
                  type="button"
                  aria-pressed={screen.view === item.view}
                  onclick={() => go(item.href, done)}
                >
                  {item.label()}
                </button>
              </li>
            {/each}
          {/snippet}
        </Menu>
      </div>

      <nav class="site-nav web-only" aria-label={m.nav_label()}>
        <div class="tool-links">
          {#each toolLinks as item (item.href)}
            <a
              class="nav-link"
              href={resolve(localizeHref(item.href) as Pathname)}
              aria-current={screen.view === item.view ? 'page' : undefined}
            >
              {item.label()}
            </a>
          {/each}
        </div>
        {#if !app}
          <TestsMenu info={gamePad} nav />
        {/if}
        <a
          class="nav-link"
          href={resolve(localizeHref('/help') as Pathname)}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
        >
          {m.help_title()}
        </a>
      </nav>
    {/if}

    <!-- In the desktop app, Focus mode, or on a phone, ControllerTabs sit directly in the top bar.
         On the website outside Focus mode, a flexible spacer keeps right controls pinned to end. -->
    {#if appBar}
      <ControllerTabs />
    {:else}
      {#if controllers.details && !connected}
        <KeyboardToggle />
      {/if}
      <span class="spacer"></span>
    {/if}

    {#if appBar && !screen.phone}
      <TestsMenu info={gamePad} />
    {/if}

    {#if !app}
      <AddController labelled={!connected || !screen.phone} />
    {/if}

    {#if windows}
      <button
        type="button"
        class="get-app"
        aria-haspopup="dialog"
        onclick={() => openDialog('app')}
      >
        <Icon name="download" />
        <span class="long">{m.get_app()}</span>
        <span class="short">{m.get_app_short()}</span>
      </button>
    {/if}

    {#if appBar && screen.detailed && screen.view === 'home'}
      <button
        type="button"
        class="panel-button top-raw"
        aria-expanded={screen.panelShown}
        aria-controls="details"
        onclick={() => screen.showPanel(!screen.panelShown)}
      >
        <Icon name="debug" />
        <span>{m.tab_raw()}</span>
      </button>
    {/if}

    {#if screen.focusMode}
      <button
        type="button"
        class="icon-button focus-button web-only"
        aria-pressed="true"
        aria-label={m.focus_exit()}
        title={m.focus_exit()}
        data-focus-toggle
        onclick={() => screen.setFocusMode(false)}
      >
        <Icon name="windowed" />
      </button>
    {/if}

    <!-- Website theme (single-icon hover/focus menu) & language controls: stay steady on web. -->
    {#if !screen.focusMode}
      <div class="web-controls web-only">
        <span class="mode-slot"><ModePicker /></span>
        <span class="lang-slot">
          <LanguagePicker bar />
          {#if unreviewed()}
            <button
              type="button"
              class="unreviewed-chip"
              aria-haspopup="dialog"
              title={m.translation_unreviewed_about({ feedback: m.feedback() })}
              data-unreviewed
              onclick={() => openDialog('feedback')}
            >
              {m.translation_unreviewed()}
            </button>
          {/if}
        </span>
      </div>
    {/if}

    <PhoneMenu />
    {#if app}
      <WindowControls />
    {/if}
  </div>
</header>

<style>
  @layer components {
    .top {
      grid-area: top;
      position: relative;
      background: var(--bar);
      border-block-end: 1px solid var(--border-subtle);
      user-select: none;
    }

    .bar-inner {
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 52px;
      inline-size: 100%;
      --gutter: 12px;
      padding-inline: var(--gutter);
    }

    /* Aligned with the 84rem website page column across disconnected, connected, and docked-Raw
       states: stays viewport-centered on ultrawide monitors where Raw fits in the right margin,
       and shifts inline-start in lockstep with Stage, HomeContent and WebFooter once Raw intrudes. */
    :global(:root:not([data-app]):not([data-phone])) .top:not(.focus) .bar-inner {
      max-inline-size: min(84rem, calc(100% - var(--panel-live, 0px)));
      margin-inline-start: max(
        0px,
        min(calc((100% - 84rem) / 2), calc(100% - var(--panel-live, 0px) - 84rem))
      );
      margin-inline-end: auto;
      padding-inline: 20px;
    }

    /* Inside the app, keep the 48px title bar height and hide all website-only controls. */
    :global(:root[data-app]) .bar-inner {
      min-block-size: 48px;
    }

    :global(:root[data-app]) .web-only,
    :global(:root[data-app]) .app-divider {
      display: none;
    }

    .spacer {
      flex: 1;
      min-inline-size: 0;
    }

    .divider {
      flex: none;
      inline-size: 1px;
      block-size: 24px;
      margin-inline: 4px;
      background: var(--border-subtle);
    }

    .site-nav {
      display: flex;
      align-items: center;
      gap: 2px;
      min-inline-size: 0;
    }

    .tool-links {
      display: contents;
    }

    .nav-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 10px;
      color: var(--text-muted);
      font-size: 13.5px;
      font-weight: 550;
      text-decoration: none;
      white-space: nowrap;
      transition:
        color 120ms,
        background-color 120ms;
    }

    .site-nav :global(.nav-link.games-trigger) {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 10px;
      border: 0;
      background: none;
      color: var(--text-muted);
      font-size: 13.5px;
      font-weight: 550;
      white-space: nowrap;
      transition:
        color 120ms,
        background-color 120ms;
    }

    .site-nav :global(.nav-link.games-trigger:hover),
    .site-nav :global(.nav-link.games-trigger[aria-expanded='true']) {
      background: var(--accent-soft);
      color: var(--text);
    }

    .bar-inner > :global(.menu-wrap:has(.top-games)) {
      align-self: center;
    }

    .top :global(.top-games) {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 10px;
      border-color: var(--border-subtle);
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      font-weight: 550;
      white-space: nowrap;
    }

    .top :global(.top-games:hover),
    .top :global(.top-games[aria-expanded='true']) {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .top :global(.games-trigger .icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    .nav-link:hover {
      background: var(--accent-soft);
      color: var(--text);
    }

    .nav-link[aria-current='page'] {
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 700;
    }

    /* Single-row mobile active-page switcher beside the logo. */
    .mobile-switcher {
      display: none;
      align-items: center;
      flex: none;
    }

    .mobile-switcher :global(.switcher-trigger) {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 30px;
      padding-inline: 10px;
      border: 0;
      background: var(--accent-soft);
      color: var(--accent-text);
      font-size: 13px;
      font-weight: 650;
      white-space: nowrap;
    }

    .mobile-switcher :global(.switcher-trigger:hover) {
      background: color-mix(in oklab, var(--accent-soft), var(--accent) 16%);
    }

    .caret {
      font-size: 11px;
      color: var(--accent-text);
    }

    .mode-slot,
    .lang-slot {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .web-controls {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: none;
    }

    .unreviewed-chip {
      min-block-size: 24px;
      padding-inline: 6px;
      border: 1px solid var(--border-subtle);
      background: none;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11px;
      white-space: nowrap;
    }

    .unreviewed-chip:hover {
      color: var(--text);
      background: var(--accent-soft);
    }

    .top-raw {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 10px;
      border-color: var(--border-subtle);
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      font-weight: 550;
      white-space: nowrap;
    }

    .top-raw :global(.icon) {
      inline-size: 15px;
      block-size: 15px;
      color: var(--text-muted);
    }

    .top-raw:hover,
    .panel-button[aria-expanded='true'],
    .focus-button[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .panel-button[aria-expanded='true'] :global(.icon) {
      color: var(--accent-text);
    }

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

    @media (max-width: 67.99em) {
      :global(:root:not([data-app]):not([data-phone]) .screen:not(.panel-closed):not(.locked))
        .tool-links {
        display: none;
      }

      :global(:root:not([data-app]):not([data-phone]) .screen:not(.panel-closed):not(.locked))
        .mobile-switcher {
        display: flex;
      }
    }

    @media (max-width: 59.99em) {
      :global(:root:not([data-app]):not([data-phone]) .screen:not(.panel-closed):not(.locked))
        .top
        :global(.add.labelled) {
        inline-size: 32px;
        padding-inline: 0;
        justify-content: center;
      }

      :global(:root:not([data-app]):not([data-phone]) .screen:not(.panel-closed):not(.locked))
        .top
        :global(.add.labelled span) {
        display: none;
      }
    }

    @media (max-width: 58em) {
      .tool-links {
        display: none;
      }

      :global(:where(:root:not([data-phone]))) .mobile-switcher {
        display: flex;
      }
    }

    @media (max-width: 44.99em) {
      :global(:root:not([data-app]):not([data-phone])) .top:not(.focus) .bar-inner {
        padding-inline: 10px;
        gap: 6px;
      }

      .nav-link,
      .site-nav :global(.nav-link.games-trigger) {
        padding-inline: 6px;
      }

      .divider {
        margin-inline: 0;
      }

      .lang-slot {
        display: none;
      }

      .top :global(.add.labelled) {
        inline-size: 32px;
        padding-inline: 0;
        justify-content: center;
      }

      .top :global(.add.labelled span) {
        display: none;
      }
    }

    /* In very narrow desktop windows, keep the logo mark alone (the wordmark stays available to
       screen readers) so the page switcher, Games, Help, Add and theme toggle fit with no overflow. */
    @media (max-width: 34em) {
      :global(:root:not([data-app]):not([data-phone])) .top:not(.focus) :global(.brand .name) {
        display: none;
      }
    }

    :global(:where(:root[data-phone])) .bar-inner {
      gap: 6px;
      --gutter: 8px;
      min-block-size: 48px;
    }

    :global(:where(:root[data-phone])) .get-app,
    :global(:where(:root[data-phone])) .panel-button,
    :global(:where(:root[data-phone])) .site-nav,
    :global(:where(:root[data-phone])) .mobile-switcher,
    :global(:where(:root[data-phone])) .app-divider,
    :global(:where(:root[data-phone])) .focus-button,
    :global(:where(:root[data-phone])) .web-controls {
      display: none;
    }

    :global(:where(:root[data-phone])) .divider {
      margin-inline: 2px;
    }

    @media (max-height: 27.99em) {
      :global(:root[data-app]) .top {
        position: sticky;
        inset-block-start: 0;
        z-index: 6;
      }
    }

    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .bar-inner {
        min-block-size: 40px;
      }
    }
  }
</style>
