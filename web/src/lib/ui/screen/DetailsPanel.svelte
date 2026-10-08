<!--
  The details panel (docs/plan.md, Details panel), beside the stage from 45em, where the top bar's
  button shows and hides it, and below 45em the phone's details, under the drawing. Its tabs, in
  order: Controller and Raw, each an icon over its name, as the phone's are; where the row has no
  room for the names, which a language's long words can take, the icons alone, the names in their
  tooltips and for screen readers. The tab shows the chosen controller's details, its tools among
  them, and scrolls inside itself. With no controller, on the website, it says what each tab will
  show. On a phone the tabs are along the bottom (PhoneTabs.svelte).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { laterParts } from '../later.svelte';
  import { getScreen, TABS, type Tab } from './screen-state.svelte';
  import { TAB_ICONS, TAB_NAMES } from './tabs';
  import { inApp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  /** Whether the panel stands at the window's left, so its button says which way it moves. */
  const left = $derived(
    (screen.panelSide === 'start') !== (getTextDirection(getLocale()) === 'rtl')
  );
  const moveText = $derived(left ? m.details_move_right() : m.details_move_left());

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const parts = $derived(laterParts());
  const tabs = TABS;
  /** What each tab shows, said before any pad on the website. */
  const ABOUT = [
    ['controller', m.tab_controller_about],
    ['raw', m.tab_raw_about]
  ] as const;
  /** Whether, with no controller, the panel is part of the website's landing (Landing.svelte). */
  const landing = $derived(!inApp());

  const tab = $derived(screen.tab);

  /** The row's width, and the width the tabs need with their names, measured from a copy laid
   * out unseen. */
  let space = $state(0);
  let needs = $state(0);
  /** Whether the tabs show their names: where they fit, and until the row is measured. */
  const named = $derived(space === 0 || needs === 0 || needs <= space);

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

{#snippet inside(each: Tab, name: boolean)}
  <Icon name={TAB_ICONS[each]} />
  {#if name}
    <span class="bold-width" data-text={TAB_NAMES[each]()}>{TAB_NAMES[each]()}</span>
  {/if}
{/snippet}

<aside
  class="panel"
  class:open={screen.panelShown}
  class:start={screen.panelSide === 'start'}
  data-section={screen.section}
  id="details"
  aria-label={m.details_label()}
>
  <div class="head">
    <div
      class="tabs"
      role="tablist"
      aria-label={m.details_label()}
      tabindex="-1"
      onkeydown={keys}
      bind:clientWidth={space}
    >
      {#each tabs as each (each)}
        <button
          type="button"
          role="tab"
          id="tab-{each}"
          aria-selected={each === tab}
          aria-controls="details-tab"
          tabindex={each === tab ? 0 : -1}
          aria-label={named ? undefined : TAB_NAMES[each]()}
          title={named ? undefined : TAB_NAMES[each]()}
          onclick={() => choose(each)}
        >
          {@render inside(each, named)}
        </button>
      {/each}
    </div>
    <!-- Moves the panel to the stage's other side, where it is docked. -->
    <button
      type="button"
      class="icon-button move"
      aria-label={moveText}
      title={moveText}
      onclick={() => screen.movePanel()}
      data-move-panel
    >
      <Icon name="swap" />
    </button>
    <!-- The tabs with their names, laid out unseen to measure what they need. -->
    <div class="measure" aria-hidden="true" inert>
      <div class="row" bind:offsetWidth={needs}>
        {#each tabs as each (each)}
          <span class="tab">{@render inside(each, true)}</span>
        {/each}
      </div>
    </div>
  </div>
  <div class="body" id="details-tab" role="tabpanel" aria-labelledby="tab-{tab}">
    {#if chosen}
      <!-- The details come with what only a pad shows, once the page has painted; the stage says
           so while they load. -->
      {#if parts}
        <parts.ControllerDetails
          controller={chosen}
          labels={screen.drawn(chosen.info).labels}
          {tab}
        />
      {/if}
    {:else}
      {#if landing}
        <section class="about" aria-labelledby="details-about">
          <h3 id="details-about">{m.details_about()}</h3>
          <dl>
            {#each ABOUT as [each, says] (each)}
              <div class:current={each === tab}>
                <dt><Icon name={TAB_ICONS[each]} />{TAB_NAMES[each]()}</dt>
                <dd>{says()}</dd>
              </div>
            {/each}
          </dl>
          <p class="webhid"><Icon name="hid" />{m.details_about_webhid()}</p>
        </section>
      {:else}
        <p class="none">{m.details_none()}</p>
      {/if}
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

    .panel.start {
      border-inline-start: 0;
      border-inline-end: 1px solid var(--border-subtle);
    }

    /* At the tabs' end. */
    .move {
      align-self: center;
      margin-inline-start: auto;
      color: var(--text-muted);
    }

    /* The tabs, in a row along the panel's top. */
    .head {
      position: relative;
      display: flex;
      align-items: stretch;
      block-size: 45px;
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

    /* An icon over a name in small type, so the names fit the panel's width in more languages. */
    [role='tab'],
    .tab {
      --cut-control: 0px;
      display: grid;
      flex: none;
      justify-items: center;
      align-content: center;
      gap: 2px;
      min-block-size: 0;
      min-inline-size: 40px;
      padding-inline: 8px;
      border: 0;
      border-block: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      font-size: 12px;
      line-height: 1.2;
      white-space: nowrap;
    }

    [role='tab'] :global(.icon),
    .tab :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* A copy of the tabs, at its natural width, for measuring alone: clipped to nothing, so a
       copy wider than the panel never widens the screen. */
    .measure {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 0;
      inline-size: 0;
      overflow: hidden;
      visibility: hidden;
      pointer-events: none;
    }

    .row {
      display: flex;
      inline-size: max-content;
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

    [role='tab']:focus-visible {
      outline-offset: -2px;
    }

    /* Hidden by the top bar's button, at every width. */
    .panel:not(.open) {
      display: none;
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

    .none {
      margin: 0;
      color: var(--text-muted);
    }

    /* Before any pad, on the website: what each tab will show, the open one marked. */
    .about {
      display: grid;
      gap: 12px;
    }

    .about h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .about dl {
      display: grid;
      gap: 4px;
      margin: 0;
    }

    .about dl > div {
      padding-block: 8px;
      padding-inline: 10px;
      border-inline-start: 3px solid transparent;
    }

    .about dl > .current {
      border-inline-start-color: var(--accent);
      background: var(--accent-soft);
    }

    .about dt {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 700;
    }

    .about dd {
      margin: 2px 0 0;
      padding-inline-start: 22px;
      font-size: 13px;
      color: var(--text-muted);
    }

    .about :global(.icon) {
      flex: none;
      inline-size: 16px;
      block-size: 16px;
    }

    .webhid {
      display: flex;
      gap: 6px;
      margin: 4px 0 0;
      padding-block-start: 12px;
      border-block-start: 1px solid var(--border-subtle);
      font-size: 13px;
      color: var(--text-muted);
    }

    .webhid :global(.icon) {
      margin-block-start: 2px;
      color: var(--accent-text);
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
    }
  }
</style>
