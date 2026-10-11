<!--
  The phone's menu (docs/plan.md, Layout): a button at the top bar's end, lit while it is open,
  which opens a panel under the bar holding what a wider screen shows beside the stage and in its
  status bar, so the stage keeps the whole screen. While the chosen controller's details can show,
  the panel has three tabs, Controller and Raw, the details panel's, and Settings
  (PhoneSettings.svelte), each an icon beside its name, the open one underlined in the accent and
  bold, staying at its top as what it holds scrolls; with none, as with no controller or in All,
  it holds the settings alone, with no tabs. The panel is as tall as its tab, scrolling inside
  where that is taller than the screen leaves, the stage showing under it otherwise. It closes on
  its button, on Escape, on a press beside it, other than in a dialog its tab opened, and once a
  link in Settings acts, and opens again at the tab last chosen; the pad's name opens it at
  Controller (screen-state.svelte.ts).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon, { type IconName } from '../Icon.svelte';
  import { laterParts } from '../later.svelte';
  import { playChosen, RECORDING_TYPES } from '../recording';
  import PhoneSettings from './PhoneSettings.svelte';
  import { getScreen, TABS } from './screen-state.svelte';
  import { TAB_ICONS, TAB_NAMES } from './tabs';

  const controllers = getControllers();
  const screen = getScreen();
  const recorded = getRecorded();
  const parts = $derived(laterParts());
  const id = $props.id();
  let wrap: HTMLDivElement;
  let toggle: HTMLButtonElement;
  let drawer = $state<HTMLDivElement>();
  let file: HTMLInputElement;

  /** The menu's tabs: the details panel's, then Settings. */
  const MENU_TABS = [...TABS, 'settings'] as const;
  type MenuTab = (typeof MENU_TABS)[number];
  const NAMES: Record<MenuTab, () => string> = { ...TAB_NAMES, settings: m.settings };
  const ICONS: Record<MenuTab, IconName> = { ...TAB_ICONS, settings: 'gear' };

  /** A device whose main pointer is a finger: the tabs are a finger's height. */
  const touch = new MediaQuery('pointer: coarse');

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  /** Whether the details can show, and so the tabs. */
  const tabbed = $derived(screen.detailed && chosen !== undefined);
  const current: MenuTab = $derived(tabbed && !screen.menuSettings ? screen.tab : 'settings');

  function close(refocus: boolean): void {
    screen.menuOpen = false;
    if (refocus) toggle.focus();
  }

  /** Opens a tab, at its top. */
  function choose(tab: MenuTab): void {
    screen.menuSettings = tab === 'settings';
    if (tab !== 'settings') screen.tab = tab;
    if (drawer) drawer.scrollTop = 0;
  }

  /** A press beside the menu closes it, but in a dialog what a tab holds opened over it. */
  function outside(event: PointerEvent): void {
    const target = event.target;
    if (!screen.menuOpen || !(target instanceof Element) || wrap.contains(target)) return;
    if (!target.closest('dialog[open]')) close(false);
  }

  /** Escape closes it wherever focus is, as the pad's name, which opens it, keeps focus, but in a
   * dialog, which Escape closes instead; focus in it goes back to its button. */
  function escape(event: KeyboardEvent): void {
    if (!screen.menuOpen || event.key !== 'Escape' || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
    close(wrap.contains(document.activeElement));
  }

  /** Arrow keys move between the tabs, as in any tab list; Home and End go to either end. */
  async function keys(event: KeyboardEvent): Promise<void> {
    const at = MENU_TABS.indexOf(current);
    const back = getComputedStyle(event.currentTarget as Element).direction === 'rtl';
    const moves: Record<string, number> = {
      ArrowRight: back ? at - 1 : at + 1,
      ArrowLeft: back ? at + 1 : at - 1,
      Home: 0,
      End: MENU_TABS.length - 1
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(MENU_TABS[(next + MENU_TABS.length) % MENU_TABS.length]);
    await tick();
    document.getElementById(`${id}-${current}`)?.focus();
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={escape} />

<div class="phone-menu" class:touch={touch.current} bind:this={wrap}>
  <button
    type="button"
    class="icon-button"
    aria-expanded={screen.menuOpen}
    aria-controls={id}
    aria-label={m.menu()}
    title={m.menu()}
    data-phone-menu=""
    bind:this={toggle}
    onclick={() => (screen.menuOpen = !screen.menuOpen)}
  >
    <Icon name="menu" />
  </button>
  <!-- Over the app's title bar, where a press would otherwise drag the window. -->
  <div class="drawer" {id} hidden={!screen.menuOpen} data-no-drag bind:this={drawer}>
    {#if screen.menuOpen}
      {#if tabbed}
        <div class="tabs" role="tablist" aria-label={m.menu()} tabindex="-1" onkeydown={keys}>
          {#each MENU_TABS as tab (tab)}
            <button
              type="button"
              role="tab"
              id="{id}-{tab}"
              aria-selected={tab === current}
              aria-controls="{id}-panel"
              tabindex={tab === current ? 0 : -1}
              onclick={() => choose(tab)}
            >
              <Icon name={ICONS[tab]} />
              <span class="bold-width" data-text={NAMES[tab]()}>{NAMES[tab]()}</span>
            </button>
          {/each}
        </div>
      {/if}
      <div
        id="{id}-panel"
        class="panel"
        class:details={current !== 'settings'}
        role={tabbed ? 'tabpanel' : undefined}
        aria-labelledby={tabbed ? `${id}-${current}` : undefined}
      >
        {#if current === 'settings'}
          <PhoneSettings done={() => close(false)} openRecording={() => file.click()} />
        {:else if chosen && parts}
          <!-- The details come with what only a pad shows, once the page has painted. -->
          <parts.ControllerDetails
            controller={chosen}
            labels={screen.drawn(chosen.info).labels}
            tab={current}
          />
        {/if}
      </div>
    {/if}
  </div>
  <!-- Outside the panel, which goes once the menu closes, as it does before the file is chosen. -->
  <input
    type="file"
    accept={RECORDING_TYPES}
    hidden
    bind:this={file}
    onchange={() => playChosen(file, recorded)}
  />
</div>

<style>
  @layer components {
    /* Only in the phone's layouts: upright, or a phone held sideways. */
    .phone-menu {
      display: none;
      margin-inline-start: auto;
    }

    @media (max-width: 44.99em),
      (orientation: landscape) and (max-height: 30em) and (pointer: coarse) {
      .phone-menu {
        display: flex;
        align-items: center;
      }
    }

    /* Across the top bar, from under it, as tall as its tab, or as the screen leaves, scrolling
       inside past that. */
    .drawer {
      position: absolute;
      inset-block-start: calc(100% + 1px);
      inset-inline: 0;
      z-index: 20;
      max-block-size: calc(100dvh - 100% - 8px);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--surface-raised);
      border-block-end: 1px solid var(--border);
      filter: drop-shadow(0 8px 18px var(--shadow));
    }

    /* The tabs, of one width, staying at the top as what the open one holds scrolls. */
    .tabs {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      background: var(--surface-raised);
      border-block-end: 1px solid var(--border-subtle);
    }

    [role='tab'] {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-block-size: 44px;
      padding-inline: 4px;
      border: 0;
      border-block-end: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      font-size: 14px;
    }

    [role='tab'][aria-selected='true'] {
      border-block-end-color: var(--accent);
      color: var(--text);
      font-weight: 700;
    }

    [role='tab']:focus-visible {
      outline-offset: -2px;
    }

    /* Only where a pointer hovers: a finger's tap would leave the tab it chose shaded. */
    @media (hover: hover) {
      [role='tab']:hover {
        background: var(--accent-soft);
        color: var(--text);
      }
    }

    .touch [role='tab'] {
      min-block-size: 48px;
      font-size: 15px;
    }

    /* The details, set out as in the docked panel. */
    .panel.details {
      display: grid;
      align-content: start;
      gap: 14px;
      padding-block: 12px 16px;
      padding-inline: 14px;
    }
  }
</style>
