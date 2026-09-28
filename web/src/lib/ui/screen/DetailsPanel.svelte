<!--
  The details panel (docs/plan.md, Details panel), beside the stage from 75em, over it from 45em
  to 75em; at either, the toolbar's button shows and hides it and its own closes it, and below 45em the phone's
  details, under the drawing. Its tabs, in order: Buttons, Timing, Sticks, Motion, Device, and
  once A B X Y Y B A has shown it, Debug. The tab shows the chosen controller's details, and
  scrolls inside itself. On a phone the tabs are along the bottom (PhoneTabs.svelte), and the
  toolbar's pickers sit at the top of the details.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import ControllerDetails from '../ControllerDetails.svelte';
  import Icon from '../Icon.svelte';
  import { getScreen, type Tab } from './screen-state.svelte';
  import { TAB_NAMES, shownTabs } from './tabs';
  import Toolbar from './Toolbar.svelte';

  const controllers = getControllers();
  const screen = getScreen();

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const tabs = $derived(shownTabs(controllers.details));
  /** The open tab, or Buttons once Debug is hidden again. */
  const tab = $derived(tabs.includes(screen.tab) ? screen.tab : 'buttons');

  /** Arrow keys move between the tabs, as in any tab list; Home and End go to either end. */
  async function keys(event: KeyboardEvent): Promise<void> {
    const at = tabs.indexOf(tab);
    const back = getComputedStyle(event.currentTarget as Element).direction === 'rtl';
    const moves: Record<string, number> = {
      ArrowRight: back ? at - 1 : at + 1,
      ArrowLeft: back ? at + 1 : at - 1,
      Home: 0,
      End: tabs.length - 1
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    screen.tab = tabs[(next + tabs.length) % tabs.length];
    await tick();
    document.getElementById(`tab-${screen.tab}`)?.focus();
  }

  function choose(next: Tab): void {
    screen.tab = next;
  }
</script>

<aside
  class="panel"
  class:open={screen.panelOpen}
  data-section={screen.section}
  id="details"
  aria-label={m.details_label()}
>
  <div class="head">
    <div class="tabs" role="tablist" aria-label={m.details_label()} tabindex="-1" onkeydown={keys}>
      {#each tabs as each (each)}
        <button
          type="button"
          role="tab"
          id="tab-{each}"
          class:debug={each === 'debug'}
          aria-selected={each === tab}
          aria-controls="details-tab"
          tabindex={each === tab ? 0 : -1}
          onclick={() => choose(each)}
        >
          <span class="bold-width" data-text={TAB_NAMES[each]()}>{TAB_NAMES[each]()}</span>
        </button>
      {/each}
    </div>
    <button
      type="button"
      class="icon-button close"
      aria-label={m.details_close()}
      onclick={() => (screen.panelOpen = false)}
    >
      <Icon name="close" />
    </button>
  </div>
  <div class="body" id="details-tab" role="tabpanel" aria-labelledby="tab-{tab}">
    <div class="phone-tools">
      <Toolbar inPanel />
    </div>
    {#if chosen}
      <ControllerDetails controller={chosen} labels={screen.drawn(chosen.info).labels} {tab} />
    {:else}
      <p class="none">{m.details_none()}</p>
    {/if}
  </div>
</aside>

<style>
  @layer components {
    .panel {
      grid-area: panel;
      display: grid;
      /* Its own width, however wide what a tab holds: a long line wraps or scrolls inside. */
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      min-block-size: 0;
      background: var(--surface);
      border-inline-start: 1px solid var(--border-subtle);
    }

    .head {
      display: flex;
      align-items: stretch;
      min-block-size: 44px;
      padding-inline: 4px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .tabs {
      display: flex;
      flex: 1;
      min-inline-size: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }

    [role='tab'] {
      flex: none;
      min-block-size: 0;
      padding-inline: 10px;
      border: 0;
      border-block: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      white-space: nowrap;
    }

    [role='tab']:hover {
      background: color-mix(in oklab, var(--accent-soft) 60%, transparent);
      color: var(--text);
    }

    /* The open tab: underlined in the accent and bold, so it reads without colour too. */
    [role='tab'][aria-selected='true'] {
      border-block-end-color: var(--accent);
      color: var(--text);
      font-weight: 700;
    }

    [role='tab'].debug {
      color: var(--warn);
    }

    [role='tab']:focus-visible {
      outline-offset: -2px;
    }

    /* Hidden by its own close button or the toolbar's, at every width. */
    .panel:not(.open) {
      display: none;
    }

    .close {
      display: inline-grid;
      align-self: center;
    }

    .body {
      display: grid;
      align-content: start;
      gap: 14px;
      min-block-size: 0;
      padding-block: 12px 16px;
      padding-inline: 14px;
      overflow: auto;
      overscroll-behavior: contain;
    }

    .phone-tools {
      display: none;
    }

    .none {
      margin: 0;
      color: var(--text-muted);
    }

    /* Over the stage, at its end, until its close button or the toolbar's closes it. */
    @media (max-width: 74.99em) {
      .panel {
        grid-area: stage;
        justify-self: end;
        inline-size: min(24rem, 72%);
        z-index: 6;
        box-shadow:
          0 0 0 1px var(--border-subtle),
          0 0 30px var(--shadow);
      }
    }

    /* The phone's details, below the drawing, whenever a tab along the bottom is chosen. */
    @media (max-width: 44.99em) {
      .panel,
      .panel:not(.open) {
        grid-area: panel;
        display: grid;
        grid-template-rows: minmax(0, 1fr);
        justify-self: stretch;
        inline-size: auto;
        border: 0;
        box-shadow: none;
      }

      .panel[data-section='overview'] {
        display: none;
      }

      .head {
        display: none;
      }

      .phone-tools {
        display: block;
      }
    }
  }
</style>
