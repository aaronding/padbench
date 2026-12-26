<!--
  The phone's menu's Settings (docs/plan.md, Layout), what a wider screen's top bar holds: the
  mode and the language, at a finger's size on a touch device, with a mark under them where no
  native speaker has reviewed the language, "AI-translated", which opens Feedback as the top bar's
  does (the sentence itself is About's, which comes after the first paint); then Open recording
  while the debugging details are shown, page navigation (Tester, Polling rate), Games and Help,
  each of which closes the menu. About, Privacy and Feedback live in the bottom footer instead so
  links are not duplicated between the footer and the hamburger menu, and appear here only when the
  connected sideways home tester hides the footer to fit one screen. Help opens Help's home in a
  new tab on the website, and in Help's own window in the app. In two columns where the screen is
  wide enough, as on a phone held sideways.
-->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { unreviewed } from '$lib/languages';
  import { takesSocdCheck } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import { GAMES } from './TestsMenu.svelte';
  import { getScreen } from './screen-state.svelte';
  import { openHelp } from './window';

  let {
    done,
    openRecording
  }: {
    /** Closes the menu, before a link acts. */
    done: () => void;
    /** Asks for a recording to open, from the menu's own file input, which stays once the menu
     * closes. */
    openRecording: () => void;
  } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const id = $props.id();
  let gamesOpen = $state(false);
  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const gamePad = $derived(
    chosen && !screen.all && (chosen.info.buttons.length > 0 || chosen.info.axes.length > 0)
      ? chosen.info
      : undefined
  );
  const gamesAvailable = $derived(
    gamePad !== undefined && (GAMES.some(([, takes]) => takes(gamePad)) || takesSocdCheck(gamePad))
  );
  /** A device whose main pointer is a finger: every row is a finger's height. A narrow window on a
   * computer keeps them an ordinary menu's. */
  const touch = new MediaQuery('pointer: coarse');
  /** Whether the 1-line WebFooter is hidden (locked landscape home tester with a connected pad),
   * in which case Feedback, About and Privacy appear here so they stay reachable without ever
   * duplicating a visible footer. */
  const footerHidden = $derived(
    screen.view === 'home' &&
      (screen.focusMode || (screen.sideways && screen.shownOf(controllers).length > 0))
  );
  const LINKS = [
    ['feedback', m.feedback],
    ['about', m.about],
    ['privacy', m.privacy_title]
  ] as const;

  const PAGES = [
    ['/', m.nav_tester],
    ['/polling-rate-test', m.nav_polling],
    ['/stick-drift-test', m.nav_drift]
  ] as const;

  function openGame(name: (typeof GAMES)[number][0] | 'socd'): void {
    if (!gamePad) return;
    done();
    openDialog(name, gamePad.id);
  }
</script>

<div class="phone-settings" class:touch={touch.current}>
  <div class="settings">
    <div class="pair">
      <ModePicker labelled />
      <LanguagePicker />
    </div>
    {#if unreviewed()}
      <button
        type="button"
        class="unreviewed"
        aria-haspopup="dialog"
        onclick={() => (done(), openDialog('feedback'))}
        data-unreviewed
      >
        {m.translation_unreviewed()}
      </button>
    {/if}
  </div>
  <ul class="links">
    {#if controllers.details}
      <li>
        <button type="button" onclick={() => (done(), openRecording())}>{m.open_recording()}</button
        >
      </li>
    {/if}
    {#each PAGES as [path, text] (path)}
      <li class="web-only">
        <button
          type="button"
          onclick={() => {
            done();
            void goto(resolve(localizeHref(path) as Pathname));
          }}>{text()}</button
        >
      </li>
    {/each}
    <li>
      <button
        type="button"
        class="games-toggle"
        aria-expanded={gamesOpen}
        aria-controls="{id}-games"
        onclick={() => (gamesOpen = !gamesOpen)}
      >
        <Icon name="games" />
        <span>{m.toolbar_games()}</span>
        <span class="caret" aria-hidden="true">{gamesOpen ? '▴' : '▾'}</span>
      </button>
      {#if gamesOpen}
        <ul class="sublinks" id="{id}-games">
          {#if gamesAvailable && gamePad}
            {#each GAMES as [name, takes, icon, text] (name)}
              {#if takes(gamePad)}
                <li>
                  <button type="button" aria-haspopup="dialog" onclick={() => openGame(name)}>
                    <Icon name={icon} />{text()}
                  </button>
                </li>
              {/if}
            {/each}
            {#if takesSocdCheck(gamePad)}
              <li class="check" role="group" aria-labelledby="{id}-check">
                <span class="heading" id="{id}-check">{m.tests_check()}</span>
                <button type="button" aria-haspopup="dialog" onclick={() => openGame('socd')}>
                  <Icon name="opposite" />{m.tests_socd()}
                </button>
              </li>
            {/if}
          {:else}
            <li class="hint">{m.tests_connect()}</li>
            {#each GAMES as [name, , icon, text] (name)}
              <li>
                <button type="button" disabled>
                  <Icon name={icon} />{text()}
                </button>
              </li>
            {/each}
          {/if}
        </ul>
      {/if}
    </li>
    <li>
      <button
        type="button"
        onclick={() => {
          done();
          void openHelp(resolve(localizeHref('/help') as Pathname));
        }}>{m.help_title()}</button
      >
    </li>
    {#if footerHidden}
      {#each LINKS as [dialog, text] (dialog)}
        <li>
          <button
            type="button"
            onclick={() => (
              done(),
              openDialog(dialog, undefined, { shallow: screen.view !== 'home' })
            )}>{text()}</button
          >
        </li>
      {/each}
    {/if}
  </ul>
</div>

<style>
  @layer components {
    /* The settings, then the links, beside them where the screen is wide enough. */
    .phone-settings {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
      gap: 8px 16px;
      padding: 8px;
    }

    .settings {
      display: grid;
      align-content: start;
      gap: 8px;
      padding: 6px;
    }

    .settings :global(.segments) {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
    }

    .pair {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 8px;
    }

    .settings :global(:is(.mode-toggle.labelled, select)) {
      inline-size: 100%;
      block-size: 36px;
      min-block-size: 36px;
    }

    .settings :global(.language) {
      display: grid;
    }

    /* The language's name, drawn over its box, is as tall as the box and as large as the other
       rows' text, with a line height two pixels under its height, as LanguagePicker.svelte's own
       is, so the name is centred in the box rather than at its top. */
    .settings :global(.language .shown) {
      block-size: 36px;
      line-height: 34px;
      font-size: 14px;
    }

    /* The mark of a translation nobody has reviewed, small under the language it is about. */
    .unreviewed {
      justify-self: end;
      min-block-size: 24px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: none;
      color: var(--text-muted);
      font-size: 12px;
    }

    .links {
      display: grid;
      align-content: start;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .links button {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      gap: 8px;
      inline-size: 100%;
      padding-block: 8px;
      padding-inline: 10px;
      border: 0;
      background: none;
      color: var(--text);
      text-align: start;
    }

    .links button:hover:not(:disabled) {
      background: var(--accent-soft);
    }

    .links button:disabled {
      opacity: 0.48;
      cursor: default;
    }

    .games-toggle .caret {
      margin-inline-start: auto;
      font-size: 11px;
      color: var(--text-muted);
    }

    .sublinks {
      display: grid;
      gap: 2px;
      margin: 0;
      padding-block: 2px 4px;
      padding-inline: 12px 0;
      list-style: none;
      border-inline-start: 1px solid var(--border-subtle);
      margin-inline-start: 14px;
    }

    .sublinks .hint {
      padding-block: 4px;
      padding-inline: 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .sublinks .check {
      display: grid;
      gap: 2px;
      padding-block-start: 4px;
      border-block-start: 1px solid var(--border-subtle);
      margin-block-start: 2px;
    }

    .sublinks .heading {
      padding-inline: 10px;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* A finger's size: every row 48 pixels high, with 16-pixel text, which also keeps iOS from
       zooming in when the language is chosen. */
    .touch .settings :global(:is(.mode-toggle.labelled, select)) {
      block-size: 48px;
      min-block-size: 48px;
      font-size: 16px;
    }

    .touch .settings :global(.language .shown) {
      block-size: 48px;
      line-height: 46px;
      font-size: 16px;
    }

    .touch .links button {
      min-block-size: 48px;
      font-size: 16px;
    }

    :global(:root[data-app]) .web-only {
      display: none;
    }
  }
</style>
