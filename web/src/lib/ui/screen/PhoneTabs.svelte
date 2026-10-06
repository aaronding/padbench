<!--
  The phone layout's tabs, along the bottom (docs/plan.md, Layout): the Overview, which is the
  drawing, its stick circles and the tiles, then each of the details panel's tabs, which All
  leaves out, since it shows no details; and More, since a phone has no bottom bar, with the mode,
  the language, Open recording while the debugging details are shown, Help, Feedback, About and
  Privacy. Help opens Help's pages as in the status bar: in a new tab on the website, and in the
  window in the app.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import { playChosen, RECORDING_TYPES } from '../recording';
  import SkinToggle from '../SkinToggle.svelte';
  import Menu from './Menu.svelte';
  import { getScreen, type Tab } from './screen-state.svelte';
  import { TAB_ICONS, TAB_NAMES, shownTabs } from './tabs';
  import { inApp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  const recorded = getRecorded();
  let file: HTMLInputElement;

  /** Inside the app, where Help opens in the window rather than in a new tab. */
  let app = $state(false);
  onMount(() => (app = inApp()));

  const tabs = $derived(screen.all ? [] : shownTabs(controllers.details));
  /** A device whose main pointer is a finger: More holds Settings, and every row is a finger's
   * height. A narrow window on a computer keeps the small controls in More itself. */
  const touch = new MediaQuery('pointer: coarse');
  const MORE = [
    ['feedback', m.feedback],
    ['about', m.about],
    ['privacy', m.privacy_title]
  ] as const;

  const current = (tab: Tab) => screen.section === 'details' && screen.tab === tab;
</script>

<nav class="phone-tabs" aria-label={m.sections_label()}>
  <button
    type="button"
    aria-pressed={screen.section === 'overview'}
    onclick={() => (screen.section = 'overview')}
  >
    <Icon name="overview" />
    <span class="bold-width" data-text={m.section_overview()}>{m.section_overview()}</span>
  </button>
  {#each tabs as tab (tab)}
    <button
      type="button"
      class:debug={tab === 'debug'}
      aria-pressed={current(tab)}
      onclick={() => screen.open(tab)}
    >
      <Icon name={TAB_ICONS[tab]} />
      <span class="bold-width" data-text={TAB_NAMES[tab]()}>{TAB_NAMES[tab]()}</span>
    </button>
  {/each}
  <Menu class="more" label={m.more()} end up>
    {#snippet button()}
      <Icon name="menu" />
      <span>{m.more()}</span>
    {/snippet}
    {#snippet items(done)}
      {#if touch.current}
        <li>
          <button type="button" class="finger" onclick={() => (done(), openDialog('settings'))}>
            {m.settings()}
          </button>
        </li>
      {:else}
        <!-- In a box of their own, so the menu's item style, meant for its rows, passes them by. -->
        <li>
          <div class="choices">
            <ModePicker compact />
            <SkinToggle />
            <LanguagePicker />
          </div>
        </li>
      {/if}
      {#if controllers.details}
        <li>
          <button type="button" class:finger={touch.current} onclick={() => (done(), file.click())}
            >{m.open_recording()}</button
          >
        </li>
      {/if}
      <li>
        <button
          type="button"
          class:finger={touch.current}
          onclick={() => {
            done();
            const help = resolve(localizeHref('/help') as Pathname);
            if (app) void goto(help);
            else window.open(help, '_blank', 'noopener');
          }}>{m.help_title()}</button
        >
      </li>
      {#each MORE as [dialog, text] (dialog)}
        <li>
          <button
            type="button"
            class:finger={touch.current}
            onclick={() => (done(), openDialog(dialog))}>{text()}</button
          >
        </li>
      {/each}
    {/snippet}
  </Menu>
  <!-- Outside the menu, which hides its items once one is chosen. -->
  <input
    type="file"
    accept={RECORDING_TYPES}
    hidden
    bind:this={file}
    onchange={() => playChosen(file, recorded)}
  />
</nav>

<style>
  @layer components {
    .phone-tabs {
      grid-area: tabs;
      display: none;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      padding-block-end: env(safe-area-inset-bottom, 0px);
      background: var(--surface);
      border-block-start: 1px solid var(--border-subtle);
    }

    .phone-tabs :global(.more) {
      flex: 1;
    }

    /* The tabs themselves; the More menu's items are the menu's own. */
    .phone-tabs > button,
    .phone-tabs :global(.more) {
      --cut-control: 0px;
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 3px;
      min-block-size: 56px;
      padding-inline: 0;
      border: 0;
      border-block-start: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      /* Seven tabs share a phone's width: the labels shrink with it, so the longest, bold, still
         fits its share on a 320-pixel screen. */
      font-size: clamp(8.5px, 2.6vw, 11px);
    }

    .phone-tabs > button[aria-pressed='true'] {
      border-block-start-color: var(--accent);
      color: var(--text);
      font-weight: 700;
    }

    /* A row a finger can hit: 48 pixels high, with 16-pixel text. */
    .finger {
      min-block-size: 48px;
      font-size: 16px;
    }

    .choices {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 6px;
    }

    .phone-tabs > button.debug {
      color: var(--warn);
    }

    @media (max-width: 44.99em) {
      .phone-tabs {
        display: grid;
      }
    }
  }
</style>
