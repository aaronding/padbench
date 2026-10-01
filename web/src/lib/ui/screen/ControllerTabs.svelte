<!--
  A tab for each controller, only while there is more than one (docs/plan.md, Top bar), since a
  lone one is named at the stage's head: its place and its brand, the model's or its maker's, or
  for a pad with neither its own short name; where the tabs have no room for those, only its
  place. Its full name is in its tooltip and for screen readers. A chip mark says advanced mode
  reads it, and its lamp lights while any of its controls is held. Four tabs fit where the details
  panel is docked and two below, then "+N" holds the rest, whose lamp lights when any of them is
  pressed, then All, four squares, which draws every controller at once. Keyboard mode's toggle
  ends the row.

  In the Advanced view, "+N" also adds a controller in advanced mode, so there it stays, as "+",
  while nothing is hidden, even with one controller and no tabs. Keyboard mode is a Standard
  source's, so its toggle is in the Standard view alone.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { pickInAdvancedMode } from '../advanced';
  import Icon from '../Icon.svelte';
  import KeyboardToggle from '../KeyboardToggle.svelte';
  import { nameOf, tabNames } from '../names';
  import Menu from './Menu.svelte';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();

  /** How many tabs fit before "+N": four where the details panel is docked, two below it, and
   * on a phone, where the row scrolls, every one. */
  let room = $state(2);
  onMount(() => {
    const wide = matchMedia('(min-width: 75em)');
    const phone = matchMedia('(max-width: 44.99em)');
    const fit = () => (room = phone.matches ? Infinity : wide.matches ? 4 : 2);
    fit();
    wide.addEventListener('change', fit);
    phone.addEventListener('change', fit);
    return () => {
      wide.removeEventListener('change', fit);
      phone.removeEventListener('change', fit);
    };
  });

  const devices = $derived(screen.shownOf(controllers.devices));
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));
  /** The tabs shown: the first that fit, with the chosen one always among them. */
  const shown = $derived.by(() => {
    const first = devices.slice(0, room);
    return chosen && !first.includes(chosen) ? [...first.slice(0, room - 1), chosen] : first;
  });
  const rest = $derived(devices.filter((c) => !shown.includes(c)));
  /** In the Advanced view, where WebHID reads, so a controller can be added in advanced mode. */
  const advanced = $derived(screen.view === 'advanced' && controllers.sources.webhid === 'live');
  /** Keyboard mode's toggle: with the debugging details, in the Standard view. */
  const toggle = $derived(controllers.details && screen.view === 'standard');

  /** Whether there are tabs: only with more than one controller. */
  const tabbed = $derived(devices.length > 1);

  /** A controller's place, which its tab and "+N"'s list show before its name. */
  const place = (c: Controller) => String(devices.indexOf(c) + 1);

  /** How much each tab shows beside its place: its brand, or nothing. */
  type Level = 'brand' | 'place';
  const LEVELS: Level[] = ['brand', 'place'];
  const names = $derived(new Map(devices.map((c) => [c, tabNames(c, screen.recognise(c.info))])));
  /** The brand, or for a pad with none, its short name. */
  const brandOf = (c: Controller) => {
    const { name, brand } = names.get(c) ?? { name: '' };
    return brand ?? name;
  };
  /** What a tab is called for screen readers, whatever it has room to show. */
  const spoken = (c: Controller) =>
    [place(c), names.get(c)?.name, c.info.source === 'webhid' ? m.tab_advanced() : '']
      .filter(Boolean)
      .join(' ');

  /** The row's width, what the keyboard toggle after the tabs takes of it, and the width the
   * tabs need at each level, measured from copies laid out unseen. */
  let space = $state(0);
  let after = $state(0);
  const needs: Record<Level, number> = $state({ brand: 0, place: 0 });
  /** The gap between the tabs and the toggle, as the row's CSS sets it. */
  const GAP = 10;
  /** The brands, where the tabs have room for them; otherwise the places alone. Until the row is
   * measured, the brands. */
  const level = $derived.by((): Level => {
    if (space === 0) return 'brand';
    const end = toggle ? after + GAP : 0;
    return LEVELS.find((l) => needs[l] > 0 && needs[l] + end <= space) ?? 'place';
  });
  /** Whether any of a controller's controls is held, which lights its lamp. */
  const held = (c: Controller) => c.pressed.some(Boolean) || c.triggers.some(Boolean);
  const selected = (c: Controller) => !screen.all && screen.chosen === c.info.id;

  function pick(c: Controller, done: () => void): void {
    screen.choose(c.info.id);
    done();
  }

  // The browser's picker opens only from a click, so it is asked for before anything else.
  function addController(done: () => void): void {
    pickInAdvancedMode({ webhid, screen, controllers });
    done();
  }
</script>

{#snippet mark(c: Controller)}
  {#if c.info.source === 'webhid'}
    <span class="mark"
      ><Icon name="hid" /><span class="visually-hidden">{m.tab_advanced()}</span></span
    >
  {/if}
{/snippet}

{#snippet lamp(on: boolean)}
  <span class="lamp" class:on aria-hidden="true"></span>
{/snippet}

{#snippet extras(done: () => void)}
  {#if advanced}
    {#if rest.length > 0}
      <li><hr /></li>
    {/if}
    <li><button type="button" onclick={() => addController(done)}>{m.advanced_add()}</button></li>
  {/if}
{/snippet}

{#snippet inside(c: Controller, at: Level)}
  <span class="place">{place(c)}</span>
  {#if at === 'brand'}
    {@const text = brandOf(c)}
    <span class="name bold-width" data-text={text}><span>{text}</span></span>
  {/if}
  {@render mark(c)}
  {@render lamp(held(c))}
{/snippet}

<div class="tab-row" bind:clientWidth={space}>
  {#if tabbed || (devices.length > 0 && advanced)}
    <nav class="tabs" aria-label={m.controllers_heading()}>
      {#if tabbed}
        {#each shown as controller (controller.info.id)}
          <button
            type="button"
            class="tab"
            aria-pressed={selected(controller)}
            aria-label={spoken(controller)}
            title={nameOf(controller, controllers)}
            onclick={() => screen.choose(controller.info.id)}
          >
            {@render inside(controller, level)}
          </button>
        {/each}
      {/if}
      {#if rest.length > 0 || advanced}
        <Menu
          class="tab more"
          label={rest.length > 0 ? m.tabs_more({ count: String(rest.length) }) : m.tabs_options()}
        >
          {#snippet button()}
            <span>+{rest.length > 0 ? rest.length : ''}</span>
            {@render lamp(rest.some(held))}
          {/snippet}
          {#snippet items(done)}
            {#each rest as controller (controller.info.id)}
              <li>
                <button type="button" onclick={() => pick(controller, done)}>
                  {@render lamp(held(controller))}
                  {place(controller)}
                  {nameOf(controller, controllers)}
                  {@render mark(controller)}
                </button>
              </li>
            {/each}
            {@render extras(done)}
          {/snippet}
        </Menu>
      {/if}
      <!-- Every controller at once: four squares, with the count in its name and tooltip. -->
      {#if tabbed}
        <button
          type="button"
          class="tab all"
          aria-pressed={screen.all}
          aria-label={m.tabs_all({ count: String(devices.length) })}
          title={m.tabs_all({ count: String(devices.length) })}
          onclick={() => screen.showAll()}
        >
          <Icon name="overview" />
        </button>
      {/if}
    </nav>
  {/if}
  {#if tabbed}
    <!-- The tabs at each level, laid out unseen to measure what each needs. -->
    <div class="measure" aria-hidden="true" inert>
      {#each LEVELS as at (at)}
        <div class="tabs" bind:offsetWidth={needs[at]}>
          {#each shown as controller (controller.info.id)}
            <span class="tab">{@render inside(controller, at)}</span>
          {/each}
          {#if rest.length > 0 || advanced}
            <span class="tab more"
              ><span>+{rest.length > 0 ? rest.length : ''}</span>{@render lamp(false)}</span
            >
          {/if}
          <span class="tab all"><Icon name="overview" /></span>
        </div>
      {/each}
    </div>
  {/if}
  <!-- Keyboard mode waits on how it should be offered (docs/plan.md, Keyboard source): until then
     its toggle shows only with the debugging details. -->
  {#if toggle}
    <span class="after" bind:offsetWidth={after}><KeyboardToggle /></span>
  {/if}
</div>

<style>
  @layer components {
    /* The rest of the bar's width, which the tabs are fitted to. */
    .tab-row {
      position: relative;
      display: flex;
      flex: 1;
      align-items: center;
      align-self: stretch;
      gap: 10px;
      min-inline-size: 0;
    }

    .after {
      display: flex;
      flex: none;
    }

    /* Copies of the tabs, at their natural width, for measuring alone. */
    .measure {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 0;
      visibility: hidden;
      pointer-events: none;
    }

    .measure .tabs {
      position: absolute;
      inline-size: max-content;
    }

    .tabs {
      display: flex;
      align-items: stretch;
      align-self: stretch;
      gap: 2px;
      min-inline-size: 0;
    }

    .tab,
    .tabs :global(.tab) {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      gap: 6px;
      min-inline-size: 0;
      padding-inline: 10px;
      border: 0;
      border-block: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .tab:hover,
    .tabs :global(.tab:hover) {
      color: var(--text);
      background: color-mix(in oklab, var(--accent-soft) 60%, transparent);
    }

    /* The chosen tab: underlined in the accent and bold. */
    .tab[aria-pressed='true'] {
      border-block-end-color: var(--accent);
      color: var(--text);
      font-weight: 700;
    }

    .all :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    .tabs :global(.more) {
      flex: none;
      font-weight: 700;
    }

    .place {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 18px;
      block-size: 18px;
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
    }

    /* The brand's width is its bold width from the start, and it shortens with an ellipsis
       rather than run past its tab while the row is measured again. */
    .name {
      min-inline-size: 0;
      grid-template-columns: minmax(0, max-content);
      justify-items: stretch;
      text-align: center;
    }

    .name > span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mark {
      display: inline-flex;
      flex: none;
      color: var(--accent-text);
    }

    .mark :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    .lamp {
      flex: none;
      inline-size: 7px;
      block-size: 7px;
      background: var(--border-subtle);
      transform: rotate(45deg);
    }

    .lamp.on {
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent);
    }

    @media (forced-colors: active) {
      .lamp.on {
        background: Highlight;
      }
    }

    /* On a phone every controller has a tab, and the row scrolls where they do not fit. */
    @media (max-width: 44.99em) {
      .tabs {
        overflow-x: auto;
        scrollbar-width: none;
      }

      .tab,
      .tabs :global(.tab) {
        gap: 4px;
        padding-inline: 7px;
      }
    }
  }
</style>
