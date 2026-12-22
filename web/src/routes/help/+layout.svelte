<!--
  Help's pages (docs/plan.md, Help center), laid out as where they are read. On the website, as a
  site's pages are: a top bar as wide as the page, with the logo and name as the page's heading,
  leading back to the tester, Help's name, the mode, High contrast and the language as the top bar's
  own buttons, and a link back to the tester; the page, with Help's navigation beside it, staying in
  view as the page scrolls, the two together no wider than the tree and a line of the article's
  text; and a footer as wide, with the copyright and a row of plain links at its end. The page
  scrolls as one. In the app, as the app is, in Help's own window beside the tester's: the top bar
  is the window's title bar, which drags the window and ends with the window's buttons, and the
  bottom bar holds Privacy, the mode, High contrast, the language and About; both stay, and only the
  page between them scrolls, beside the tree, which scrolls on its own. There the way back, the
  logo or Open the tester, brings the tester's window forward, and the tester's window never shows
  Help. On a phone, or in a window as narrow, the top bar keeps the logo alone, Help and the way
  back as icons, and a menu button, whose panel slides in over the page with the navigation, and on
  the website the settings, and which Back closes. On the website the sources still start in the
  root layout, so going to Help and back resets no measurement. About and Privacy open over Help's
  page, as they do over the tester's, and Back closes them there. In a language Help has yet to
  reach, its frame is in that language and its pages in English, under a line saying so.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { afterNavigate, beforeNavigate, goto, pushState } from '$app/navigation';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import HelpNav from '$lib/help/HelpNav.svelte';
  import { helpLanguage } from '$lib/languages';
  import { helpHref } from '$lib/help/tree';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Brand from '$lib/ui/Brand.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import LanguagePicker from '$lib/ui/LanguagePicker.svelte';
  import ModePicker from '$lib/ui/ModePicker.svelte';
  import AboutDialog from '$lib/ui/dialogs/AboutDialog.svelte';
  import type { RoutedDialog } from '$lib/ui/dialogs/dialogs';
  import FeedbackDialog from '$lib/ui/dialogs/FeedbackDialog.svelte';
  import PrivacyDialog from '$lib/ui/dialogs/PrivacyDialog.svelte';
  import WindowControls from '$lib/ui/screen/WindowControls.svelte';
  import {
    inApp,
    inHelpWindow,
    menuOnTitleBar,
    openHelp,
    pressOnTitleBar,
    showTester,
    windowControl
  } from '$lib/ui/screen/window';

  let { children } = $props();

  const home = $derived(page.route.id === '/help');
  const tester = resolve(localizeHref('/') as Pathname);
  const polling = resolve(localizeHref('/polling-rate-test') as Pathname);
  const privacy = resolve(localizeHref('/privacy') as Pathname);
  const about = resolve(localizeHref('/about') as Pathname);

  /** Inside the app, where Help is in a window of its own, for what the page does there. Known
   * once the page runs, since the pages are prerendered for the website; how it is laid out
   * follows static/mode.js's mark instead, there before the first paint. */
  let app = $state(false);
  onMount(() => {
    app = inApp();
    if (!app) return;
    if (!inHelpWindow()) {
      // The tester's window never shows Help, which has a window of its own: Help opens there,
      // at this page, and the tester comes back.
      void openHelp(page.url.pathname + page.url.hash);
      void goto(tester, { replaceState: true });
      return;
    }
    // Laid out as the app is, the page scrolls between the bars rather than the window, so the
    // part the address names, which the window was scrolled to as the page loaded, is brought into
    // view again, as a link to it within Help brings it.
    const part =
      page.url.hash && document.getElementById(decodeURIComponent(page.url.hash.slice(1)));
    if (part) void tick().then(() => part.scrollIntoView());
  });

  /** In Help's window, Help alone shows, and the tester keeps its own window: a link out of Help
   * to About or Privacy opens it over Help's page, as the bottom bar's do, and one to the tester,
   * the logo or Open the tester, brings the tester's window forward. */
  beforeNavigate((navigation) => {
    const to = navigation.to?.route.id;
    if (!inHelpWindow() || navigation.willUnload || !to || to.startsWith('/help')) return;
    navigation.cancel();
    const dialog = to.endsWith('/about') ? 'about' : to.endsWith('/privacy') ? 'privacy' : null;
    if (dialog) pushState('', { overHelp: dialog });
    else void showTester();
  });

  /** In the app, what scrolls: the page between the bars, or in a wide window the page beside the
   * tree, which a new page starts at the top of, as a window would, unless its address names a
   * part, which the router scrolls to. */
  let scroller: HTMLElement;
  let article: HTMLElement;
  afterNavigate(({ to }) => {
    if (!app || to?.url.hash) return;
    scroller.scrollTop = 0;
    article.scrollTop = 0;
  });

  /** The menu, on a phone or in a window as narrow: a panel over the page, a modal dialog, so
   * focus, Escape and the backdrop come from the browser. It opens by shallow routing, as About
   * and Privacy do, so Back closes it, as do Escape, its close button and a press on the backdrop,
   * each by going back. A page chosen from it takes its place in history, so Back from that page
   * returns to the one the menu was opened on. Its contents are there only while it is open, so
   * the navigation and the settings are each on the page once. Once the window is wide enough for
   * the tree beside the page, it closes. */
  let menu: HTMLDialogElement;
  const menuOpen = $derived(page.state.helpMenu === true);
  /** Gone back already, so a second press before the menu closes does not leave the page. */
  let leaving = false;
  const wide = new MediaQuery('min-width: 45em');

  function openMenu(): void {
    pushState('', { helpMenu: true });
  }

  function closeMenu(): void {
    if (!page.state.helpMenu || leaving) return;
    leaving = true;
    history.back();
  }

  // Open as the page's state says, once its contents are in, so its first button takes the focus.
  $effect(() => {
    if (menuOpen) {
      if (!menu.open) menu.showModal();
      return;
    }
    leaving = false;
    if (menu.open) menu.close();
  });

  $effect(() => {
    if (wide.current) closeMenu();
  });

  /** Escape goes back, as Back does; a second Escape, which the browser closes the dialog on
   * outright, goes back too, from `closed`. */
  function cancelMenu(event: Event): void {
    event.preventDefault();
    closeMenu();
  }

  /** Choosing the page already shown only closes the menu. */
  function chooseFromMenu(event: MouseEvent): void {
    const link = (event.target as Element).closest('a');
    if (link?.getAttribute('aria-current') !== 'page') return;
    event.preventDefault();
    closeMenu();
  }

  /** Opens About or Privacy over Help's page, by shallow routing, so Back closes it and the page
   * stays as it was; a click that asks for a new tab or window goes to its address, as a link's
   * does. */
  function over(event: MouseEvent, dialog: RoutedDialog): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    pushState('', { overHelp: dialog });
  }

  /** A press on the title bar's empty space, in the app, drags or maximises the window. */
  function press(event: MouseEvent): void {
    if (!app) return;
    const action = pressOnTitleBar(event);
    if (!action) return;
    // No text selection starts from dragging the window.
    event.preventDefault();
    void windowControl(action);
  }
</script>

<!-- What is the website's alone and what is the app's alone are both on the page, and the mark
     static/mode.js puts on <html> before the first paint, in the app, shows one or the other, so
     the page is laid out as where it is read from the start, never the website's way first. -->
<div class="help">
  <!-- In the app, the window's title bar: dragging it and its menu on a right click are the
       system's pointer gestures, the system's shortcuts move the window from the keyboard, and Tab
       reaches the bar's buttons. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header class="top" onmousedown={press} oncontextmenu={menuOnTitleBar}>
    <div class="row">
      <Brand short={false} link heading={false} />
      <span class="divider" aria-hidden="true"></span>
      <nav class="site-nav web-only" aria-label={m.nav_label()}>
        <a class="nav-link" href={tester}>{m.nav_tester()}</a>
        <a class="nav-link" href={polling}>{m.nav_polling()}</a>
        <a class="nav-link" href={helpHref('')} aria-current="page">{m.help_title()}</a>
      </nav>
      <a class="here app-only" href={helpHref('')} aria-current={home ? 'page' : undefined}>
        <Icon name="help" /><span class="label">{m.help_title()}</span>
      </a>
      <span class="spacer"></span>
      <div class="web-controls web-only">
        <span class="mode-slot"><ModePicker /></span>
        <span class="lang-slot"><LanguagePicker bar /></span>
      </div>
      <a class="tester app-only" data-cut-control href={tester}>
        <Icon name="device" /><span class="label">{m.help_open_tester()}</span>
      </a>
      <button
        type="button"
        class="icon-button opens-menu"
        aria-label={m.help_menu()}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        onclick={openMenu}
      >
        <Icon name="menu" />
      </button>
      <div class="window-buttons app-only">
        <WindowControls />
      </div>
    </div>
  </header>
  <div class="scroll" bind:this={scroller}>
    <div class="body">
      <!-- In a language Help has yet to reach, the page is English's, marked as English, under a
           line in the page's own language saying so. -->
      <main bind:this={article} lang={helpLanguage()}>
        {#if helpLanguage()}
          <p class="untranslated" lang={getLocale()}>
            {m.help_untranslated({
              language: new Intl.DisplayNames([getLocale()], { type: 'language' }).of(
                helpLanguage()!
              )!
            })}
          </p>
        {/if}
        {@render children()}
      </main>
      <div class="nav">
        <HelpNav />
      </div>
    </div>
    <footer class="web-foot web-only">
      <div class="foot-inner">
        <span class="foot-copy">© 2026 <strong>{m.site_name()}</strong></span>
        <div class="foot-end">
          <nav class="foot-links" aria-label={m.footer_col_site()}>
            <a href={helpHref('')}>{m.help_title()}</a>
            <a href={about} onclick={(event) => over(event, 'about')}>{m.about()}</a>
            <a href={privacy} onclick={(event) => over(event, 'privacy')}>{m.privacy_title()}</a>
            <button
              type="button"
              aria-haspopup="dialog"
              onclick={() => pushState('', { overHelp: 'feedback' })}
            >
              {m.feedback()}
            </button>
          </nav>
          <span class="foot-lang">
            <LanguagePicker compact />
          </span>
        </div>
      </div>
    </footer>
  </div>
  <footer class="bottom app-only">
    <a class="plain" href={privacy} onclick={(event) => over(event, 'privacy')}>
      <Icon name="lock" />{m.privacy_link()}
    </a>
    <span class="spacer"></span>
    <ModePicker compact />
    <LanguagePicker compact />
    <a class="plain" href={about} onclick={(event) => over(event, 'about')}>{m.about()}</a>
  </footer>
</div>

<!-- A press on the dialog itself, outside its panel, is on the backdrop. -->
<dialog
  class="menu"
  aria-label={m.help_menu()}
  bind:this={menu}
  oncancel={cancelMenu}
  onclose={closeMenu}
  onclick={(event) => event.target === menu && closeMenu()}
>
  {#if menuOpen}
    <!-- A page chosen here replaces the menu's place in history. The click is a link's, as Enter
         on one is, caught as it passes the panel. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="panel" data-sveltekit-replacestate onclick={chooseFromMenu}>
      <div class="panel-head">
        {#if !app}
          <ModePicker />
          <LanguagePicker bar />
        {/if}
        <span class="spacer"></span>
        <button type="button" class="icon-button" aria-label={m.dialog_close()} onclick={closeMenu}>
          <Icon name="close" />
        </button>
      </div>
      {#if !app}
        <nav class="drawer-pages" aria-label={m.nav_label()}>
          <a href={tester}>{m.nav_tester()}</a>
          <a href={polling}>{m.nav_polling()}</a>
        </nav>
      {/if}
      <HelpNav />
    </div>
  {/if}
</dialog>

<AboutDialog open={page.state.overHelp === 'about'} onclose={() => history.back()} />
<PrivacyDialog open={page.state.overHelp === 'privacy'} onclose={() => history.back()} />
<FeedbackDialog open={page.state.overHelp === 'feedback'} onclose={() => history.back()} />

<style>
  @layer components {
    /* On the website, a page: the top bar, then the page and its footer, which ends it however
       short it is. */
    .help {
      display: grid;
      grid-template-rows: auto 1fr;
      min-block-size: 100dvh;
    }

    /* Where it is read, the website or the app, from the mark static/mode.js puts on <html> before
       the first paint. */
    :global(:root[data-app]) .web-only,
    :global(:root:not([data-app])) .app-only {
      display: none;
    }

    /* The window's buttons sit in the top bar's row as if nothing held them. */
    .window-buttons {
      display: contents;
    }

    /* On the website, the page is as wide as the tree beside a line of the article's text, which
       stops at 68 characters for reading, so nothing is left empty beyond the text; it is
       measured in the page's own font size, the article's too. The top bar and the footer reach a
       little past it on each side, framing it. In the app, the page beside the tree fills the
       window, so that it scrolls wherever the pointer is over it, its scroll bar at the window's
       edge. */
    :global(:root:not([data-app])) .help {
      --page: calc(18rem + 56px + 68ch);
      --bar: calc(var(--page) + 64px);
    }

    .scroll {
      display: grid;
      grid-template-rows: 1fr auto;
    }

    /* Website top bar matches TopBar.svelte: sticky full-width bar, 84rem inner row, steady nav,
       single light/dark toggle, and language picker. */
    .top {
      position: relative;
      background: var(--bar);
      border-block-end: 1px solid var(--border-subtle);
      user-select: none;
    }

    :global(:root:not([data-app])) .top {
      position: sticky;
      inset-block-start: 0;
      z-index: 15;
    }

    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      inline-size: 100%;
      max-inline-size: 84rem;
      min-block-size: 52px;
      margin-inline: auto;
      padding-inline: 20px;
    }

    /* The wordmark stands apart from what is Help's, as from the tester's navigation. */
    .divider {
      flex: none;
      inline-size: 1px;
      block-size: 20px;
      margin-inline: 2px;
      background: var(--border-subtle);
    }

    .site-nav {
      display: flex;
      align-items: center;
      gap: 2px;
      min-inline-size: 0;
    }

    .nav-link {
      display: inline-flex;
      align-items: center;
      min-block-size: 32px;
      padding-inline: 10px;
      color: var(--text-muted);
      font-size: 13.5px;
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
      border-block-end: 2px solid transparent;
      transition:
        color 120ms,
        border-color 120ms;
    }

    .nav-link:hover {
      color: var(--text);
    }

    .nav-link[aria-current='page'] {
      color: var(--text);
      font-weight: 600;
      border-block-end-color: var(--accent);
    }

    .here {
      position: relative;
      color: var(--text);
      font-weight: 700;
      text-decoration: none;
    }

    /* Help's icon and the menu button are a phone's, or a window as narrow. */
    .here :global(.icon),
    .opens-menu {
      display: none;
    }

    .here:hover {
      text-decoration: underline;
    }

    .spacer {
      flex: 1;
    }

    .web-controls {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: none;
    }

    .mode-slot,
    .lang-slot {
      display: inline-flex;
      align-items: center;
    }

    /* Back to the tester: as tall as the buttons beside it, outlined in the accent. */
    .tester {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      block-size: 32px;
      padding-inline: 10px 12px;
      border: 1px solid var(--accent);
      color: var(--accent-text);
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
    }

    .tester:hover {
      background: var(--accent-soft);
    }

    .tester :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* The page and Help's navigation beside it, the navigation first on the screen though after
       the page in the document, so the page is what is read and reached first. */
    .body {
      display: grid;
      grid-template-columns: minmax(12rem, 18rem) minmax(0, 1fr);
      grid-template-areas: 'nav main';
      inline-size: 100%;
      max-inline-size: var(--page, 72rem);
      margin-inline: auto;
      /* Where the page's text starts below the top bar, and the tree with it. */
      --top: 24px;
    }

    main {
      grid-area: main;
      min-inline-size: 0;
      padding-block: var(--top) 48px;
      padding-inline: 28px;
    }

    .nav {
      grid-area: nav;
    }

    .untranslated {
      margin-block: 0 16px;
      padding-block: 8px;
      padding-inline: 12px;
      border-inline-start: 2px solid var(--accent);
      background: var(--accent-soft);
      color: var(--text-muted);
    }

    /* On the website, the tree stays in view as the page scrolls past it, scrolling itself where it
       is taller than the window, with a faint rule beside it from its first item to its last. It
       starts level with the page's text, and keeps that gap from the window's edges as it stays,
       so the rule never meets the top bar. */
    :global(:root:not([data-app])) .nav :global(.help-nav) {
      position: sticky;
      inset-block-start: calc(52px + var(--top));
      max-block-size: calc(100dvh - 52px - 2 * var(--top));
      margin-block: var(--top);
      padding-block: 0;
      overflow-y: auto;
      border-inline-end: 1px solid var(--border-faint);
    }

    /* In the app, a sidebar, ruled off the page from bar to bar. */
    :global(:root[data-app]) .nav {
      border-inline-end: 1px solid var(--border-subtle);
    }

    /* Website footer matches WebFooter.svelte identically. */
    .web-foot {
      border-block-start: 1px solid var(--border-faint);
      background: var(--bg);
    }

    .foot-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px 20px;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 18px 24px;
      padding-inline: 20px;
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .foot-copy strong {
      color: var(--text);
      font-weight: 650;
    }

    .foot-end {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 18px;
    }

    .foot-links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 18px;
    }

    .foot-links a,
    .foot-links button {
      --cut-control: 0px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font-size: inherit;
      text-decoration: none;
      cursor: pointer;
    }

    .foot-links a:hover,
    .foot-links button:hover {
      color: var(--accent-text);
      text-decoration: underline;
    }

    .foot-lang {
      display: none;
      align-items: center;
    }

    .drawer-pages {
      display: flex;
      gap: 8px;
      padding: 10px 16px;
      border-block-end: 1px solid var(--border-faint);
    }

    .drawer-pages a {
      padding: 4px 10px;
      border: 1px solid var(--border-subtle);
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
    }

    .drawer-pages a:hover {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    /* In the app, as the app is: the bars across the window, staying, and the page scrolling
       between them, from one edge of the window to the other. */
    :global(:root[data-app]) .help {
      grid-template-rows: auto minmax(0, 1fr) auto;
      block-size: 100dvh;
    }

    :global(:root[data-app]) .scroll {
      display: block;
      overflow-y: auto;
    }

    :global(:root[data-app]) .body {
      max-inline-size: none;
    }

    /* Wide enough for the tree beside the page, each scrolls on its own, so the tree stays in
       view as a sidebar does. */
    @media (min-width: 45em) {
      :global(:root[data-app]) .scroll {
        display: grid;
        overflow: hidden;
      }

      :global(:root[data-app]) .body {
        grid-template-rows: minmax(0, 1fr);
        min-block-size: 0;
      }

      :global(:root[data-app]) main,
      :global(:root[data-app]) .nav {
        min-block-size: 0;
        overflow-y: auto;
      }
    }

    :global(:root[data-app]) .top {
      background: var(--surface);
      border-block-end: 1px solid var(--border-subtle);
    }

    :global(:root[data-app]) .top .row {
      /* The bar's side margin, which the window's buttons reach past to sit at its very edge. */
      --gutter: 12px;
      max-inline-size: none;
      min-block-size: 48px;
      padding-inline: var(--gutter);
      border-block-end: 0;
    }

    .bottom {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
      min-block-size: 30px;
      padding-block: 3px;
      padding-inline: 12px;
      background: var(--surface);
      border-block-start: 1px solid var(--border-subtle);
      font-size: 12px;
      color: var(--text-muted);
    }

    .plain {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 24px;
      color: var(--text-muted);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .plain:hover {
      color: var(--text);
    }

    .plain :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    /* On a phone, or in a window as narrow: the logo alone, Help and the way back as icons, their
       words left to screen readers, and the menu button, whose panel holds the settings and the
       tree; the page alone below. */
    @media (max-width: 44.99em) {
      .top .row {
        gap: 6px;
        padding-inline: 12px;
      }

      .site-nav,
      .lang-slot,
      .nav {
        display: none;
      }

      .foot-lang {
        display: inline-flex;
      }

      .divider {
        display: none;
      }

      .here,
      .tester {
        display: inline-grid;
        place-items: center;
        inline-size: 36px;
        block-size: 32px;
        padding: 0;
      }

      .here :global(.icon) {
        display: block;
        inline-size: 18px;
        block-size: 18px;
      }

      .label {
        position: absolute;
        inset-block-start: 0;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }

      .opens-menu {
        display: inline-grid;
      }

      .body {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas: 'main';
      }

      main {
        padding-block: 18px 28px;
        padding-inline: 16px;
      }

      .foot-inner {
        padding-inline: 14px;
      }
    }

    /* The menu's panel, along the window's end edge, sliding in from it. */
    .menu {
      --from: 100%;
      position: fixed;
      inset-block: 0;
      inset-inline: auto 0;
      inline-size: min(20rem, calc(100% - 48px));
      max-inline-size: none;
      block-size: 100%;
      max-block-size: none;
      margin: 0;
      padding: 0;
      border: 0;
      border-inline-start: 1px solid var(--border-subtle);
      background: var(--bg);
      color: var(--text);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .menu:dir(rtl) {
      --from: -100%;
    }

    .menu[open] {
      animation: menu-in 0.18s ease-out;
    }

    .menu::backdrop {
      background: color-mix(in oklab, var(--bg), transparent 30%);
    }

    @keyframes menu-in {
      from {
        translate: var(--from) 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .menu[open] {
        animation: none;
      }
    }

    .panel-head {
      display: flex;
      align-items: center;
      gap: 6px;
      min-block-size: 56px;
      padding-inline: 12px 8px;
      border-block-end: 1px solid var(--border-subtle);
    }
  }
</style>
