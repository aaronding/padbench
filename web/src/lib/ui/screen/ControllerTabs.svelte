<!--
  A tab for each controller (docs/plan.md, Top bar): its place, its short name, a chip mark when
  advanced mode reads it, and its lamp, which lights while any of its controls is held. Four fit
  where the details panel is docked and two below, then "+N" holds the rest, whose lamp lights
  when any of them is pressed, then All, which draws every controller at once. The chosen tab's
  name is never shortened; the others' shorten with an ellipsis when room runs out.

  "+N" also offers "Select the controller you press" and, where the browser has WebHID, a way to
  add any controller in advanced mode, so it stays, as "+", while nothing is hidden. On a phone
  the tabs become a picker with all of it.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { controllerFilters } from '$lib/input/hid/decoders';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { nameOf, shortNameOf } from '../names';
  import Menu from './Menu.svelte';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();

  /** How many tabs fit before "+N": four where the details panel is docked, two below. */
  let room = $state(2);
  onMount(() => {
    const wide = matchMedia('(min-width: 75em)');
    const fit = () => (room = wide.matches ? 4 : 2);
    fit();
    wide.addEventListener('change', fit);
    return () => wide.removeEventListener('change', fit);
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

  /** A controller's place, which its tab and the picker show before its name. */
  const place = (c: Controller) => String(devices.indexOf(c) + 1);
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
  <li><hr /></li>
  <li>
    <button
      type="button"
      aria-pressed={screen.follow}
      onclick={() => {
        screen.follow = !screen.follow;
        done();
      }}
    >
      {m.tabs_follow()}
    </button>
  </li>
  {#if advanced}
    <li><button type="button" onclick={() => addController(done)}>{m.advanced_add()}</button></li>
  {/if}
{/snippet}

{#if devices.length > 0}
  <nav class="tabs" aria-label={m.controllers_heading()}>
    {#each shown as controller (controller.info.id)}
      {@const name = shortNameOf(controller)}
      <button
        type="button"
        class="tab"
        aria-pressed={selected(controller)}
        title={nameOf(controller, controllers)}
        onclick={() => screen.choose(controller.info.id)}
      >
        <span class="place">{place(controller)}</span>
        <span class="name bold-width" data-text={name}><span>{name}</span></span>
        {@render mark(controller)}
        {@render lamp(held(controller))}
      </button>
    {/each}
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
    <button type="button" class="tab" aria-pressed={screen.all} onclick={() => screen.showAll()}>
      <span class="name bold-width" data-text={m.tabs_all({ count: String(devices.length) })}>
        <span>{m.tabs_all({ count: String(devices.length) })}</span>
      </span>
    </button>
  </nav>

  <div class="picker">
    <Menu class="picker-button">
      {#snippet button()}
        {@render lamp(devices.some(held))}
        <span class="picked">
          {#if screen.all || !chosen}
            {m.tabs_all_controllers()}
          {:else}
            {place(chosen)} {nameOf(chosen, controllers)}
          {/if}
        </span>
        <Icon name="chevron" />
      {/snippet}
      {#snippet items(done)}
        {#each devices as controller (controller.info.id)}
          <li>
            <button
              type="button"
              aria-pressed={selected(controller)}
              onclick={() => pick(controller, done)}
            >
              {@render lamp(held(controller))}
              {place(controller)}
              {nameOf(controller, controllers)}
              {@render mark(controller)}
            </button>
          </li>
        {/each}
        <li>
          <button
            type="button"
            aria-pressed={screen.all}
            onclick={() => {
              screen.showAll();
              done();
            }}
          >
            {m.tabs_all_controllers()}
          </button>
        </li>
        {@render extras(done)}
      {/snippet}
    </Menu>
  </div>
{/if}

<style>
  @layer components {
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

    /* The chosen tab: underlined in the accent and bold, and never shortened. */
    .tab[aria-pressed='true'] {
      flex-shrink: 0;
      border-block-end-color: var(--accent);
      color: var(--text);
      font-weight: 700;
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

    /* The name's width is its bold width from the start; the others' shorten with an ellipsis. */
    .name {
      min-inline-size: 0;
      max-inline-size: 13.5em;
      grid-template-columns: minmax(0, max-content);
      justify-items: stretch;
      text-align: center;
    }

    .name > span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tab[aria-pressed='true'] .name {
      max-inline-size: none;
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

    .picker {
      display: none;
      min-inline-size: 0;
    }

    .picker :global(.picker-button) {
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
      min-block-size: 36px;
      padding-inline: 10px;
      border: 1px solid var(--border);
      background: var(--surface-raised);
      color: var(--text);
    }

    .picked {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .picker :global(.picker-button .icon) {
      rotate: 90deg;
    }

    @media (forced-colors: active) {
      .lamp.on {
        background: Highlight;
      }
    }

    @media (max-width: 44.99em) {
      .tabs {
        display: none;
      }

      .picker {
        display: flex;
        align-self: center;
      }
    }
  }
</style>
