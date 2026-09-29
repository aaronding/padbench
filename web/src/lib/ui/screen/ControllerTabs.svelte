<!--
  A tab for each controller (docs/plan.md, Top bar): its name, its place when there is more than
  one controller, a chip mark when advanced mode reads it, and its lamp, which lights while any of
  its controls is held. The name is its model's once one is recognised, or else its own short
  name; where the tabs have no room for the names, each shows its brand instead, and where they
  have no room for those, with several controllers, only its place, with its name still in its
  tooltip and for screen readers. Four tabs fit where the details panel is docked and two below,
  then "+N" holds the rest, whose lamp lights when any of them is pressed, then All, four squares,
  which draws every controller at once and shows only while there is more than one. Keyboard
  mode's toggle ends the row.

  Where the browser has WebHID, "+N" also adds any controller in advanced mode, so there it stays,
  as "+", while nothing is hidden.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { controllerFilters } from '$lib/input/hid/decoders';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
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

  const devices = $derived(controllers.shown);
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));
  /** The tabs shown: the first that fit, with the chosen one always among them. */
  const shown = $derived.by(() => {
    const first = devices.slice(0, room);
    return chosen && !first.includes(chosen) ? [...first.slice(0, room - 1), chosen] : first;
  });
  const rest = $derived(devices.filter((c) => !shown.includes(c)));
  /** Where WebHID reads, so any controller can be added in advanced mode. */
  const advanced = $derived(controllers.sources.webhid === 'live');

  /** A controller's place, which its tab and "+N"'s list show before its name. */
  const place = (c: Controller) => String(devices.indexOf(c) + 1);

  /** How much of its name each tab shows: the whole, its brand, or with several controllers only
   * its place, since a lone controller has nothing to be told from and so shows no place. */
  type Level = 'name' | 'brand' | 'place';
  const numbered = $derived(devices.length > 1);
  const levels: Level[] = $derived(numbered ? ['name', 'brand', 'place'] : ['name', 'brand']);
  const names = $derived(new Map(devices.map((c) => [c, tabNames(c, screen.recognise(c.info))])));
  const label = (c: Controller, level: Level) => {
    const { name, brand } = names.get(c) ?? { name: '' };
    return level === 'name' ? name : level === 'brand' ? (brand ?? name) : '';
  };
  /** What a tab is called for screen readers, whatever it has room to show. */
  const spoken = (c: Controller) =>
    [
      numbered ? place(c) : '',
      names.get(c)?.name,
      c.info.source === 'webhid' ? m.tab_advanced() : ''
    ]
      .filter(Boolean)
      .join(' ');

  /** The row's width, what the keyboard toggle after the tabs takes of it, and the width the
   * tabs need at each level, measured from copies laid out unseen. */
  let space = $state(0);
  let after = $state(0);
  const needs: Record<Level, number> = $state({ name: 0, brand: 0, place: 0 });
  /** The gap between the tabs and the toggle, as the row's CSS sets it. */
  const GAP = 10;
  /** The most of their names the tabs have room for; failing all, the least. Until the row is
   * measured, the whole names. */
  const level = $derived.by((): Level => {
    if (space === 0) return 'name';
    const toggle = controllers.details ? after + GAP : 0;
    return (
      levels.find((l) => needs[l] > 0 && needs[l] + toggle <= space) ?? levels[levels.length - 1]
    );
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
    webhid.request(controllerFilters()).catch(() => {
      // The browser refused to show its picker; the item stays for another try.
    });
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
  {#if numbered}
    <span class="place">{place(c)}</span>
  {/if}
  {#if at !== 'place'}
    {@const text = label(c, at)}
    <span class="name bold-width" data-text={text}><span>{text}</span></span>
  {/if}
  {@render mark(c)}
  {@render lamp(held(c))}
{/snippet}

<div class="tab-row" bind:clientWidth={space}>
  {#if devices.length > 0}
    <nav class="tabs" aria-label={m.controllers_heading()}>
      {#each shown as controller (controller.info.id)}
        <button
          type="button"
          class="tab"
          aria-pressed={selected(controller)}
          aria-label={level === 'name' ? undefined : spoken(controller)}
          title={nameOf(controller, controllers)}
          onclick={() => screen.choose(controller.info.id)}
        >
          {@render inside(controller, level)}
        </button>
      {/each}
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
      <!-- Every controller at once, only when there is more than one: four squares, with the count
         in its name and tooltip. -->
      {#if devices.length > 1}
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
    <!-- The tabs at each level, laid out unseen to measure what each needs. -->
    <div class="measure" aria-hidden="true" inert>
      {#each levels as at (at)}
        <div class="tabs" bind:offsetWidth={needs[at]}>
          {#each shown as controller (controller.info.id)}
            <span class="tab">{@render inside(controller, at)}</span>
          {/each}
          {#if rest.length > 0 || advanced}
            <span class="tab more"
              ><span>+{rest.length > 0 ? rest.length : ''}</span>{@render lamp(false)}</span
            >
          {/if}
          {#if numbered}
            <span class="tab all"><Icon name="overview" /></span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  <!-- Keyboard mode waits on how it should be offered (docs/plan.md, Keyboard source): until then
     its toggle shows only with the debugging details. -->
  {#if controllers.details}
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

    /* The name's width is its bold width from the start. It shortens with an ellipsis only where
       even the least the tabs can show has no room, as a lone controller's brand on a narrow
       phone. */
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
