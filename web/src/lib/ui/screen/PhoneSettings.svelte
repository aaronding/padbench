<!--
  The phone's menu's Settings (docs/plan.md, Layout), what a wider screen's status bar holds: the
  mode, High contrast and the language, at a finger's size on a touch device, with a mark under
  them where no native speaker has reviewed the language, "AI-translated", which opens Feedback as
  the status bar's does (the sentence itself is About's, which comes after the first paint); then Open
  recording while the debugging details are shown, Help, Feedback, About and Privacy, each of which
  closes the menu. Help opens Help's home as the status bar's does: in a new tab on the website, and in Help's
  own window in the app. In two columns where the screen is wide enough, as on a phone held
  sideways.
-->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { unreviewed } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from '../dialogs/dialogs';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import SkinToggle from '../SkinToggle.svelte';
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
  /** A device whose main pointer is a finger: every row is a finger's height. A narrow window on a
   * computer keeps them an ordinary menu's. */
  const touch = new MediaQuery('pointer: coarse');
  const LINKS = [
    ['feedback', m.feedback],
    ['about', m.about],
    ['privacy', m.privacy_title]
  ] as const;

  const PAGES = [
    ['/', m.nav_tester],
    ['/polling-rate-test', m.nav_polling]
  ] as const;
</script>

<div class="phone-settings" class:touch={touch.current}>
  <div class="settings">
    <ModePicker />
    <div class="pair">
      <SkinToggle labelled />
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
        onclick={() => {
          done();
          void openHelp(resolve(localizeHref('/help') as Pathname));
        }}>{m.help_title()}</button
      >
    </li>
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

    .settings :global(:is(.segments > button, .skin, select)) {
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
      inline-size: 100%;
      padding-block: 8px;
      padding-inline: 10px;
      border: 0;
      background: none;
      color: var(--text);
      text-align: start;
    }

    .links button:hover {
      background: var(--accent-soft);
    }

    /* A finger's size: every row 48 pixels high, with 16-pixel text, which also keeps iOS from
       zooming in when the language is chosen. */
    .touch .settings :global(:is(.segments > button, .skin, select)) {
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
