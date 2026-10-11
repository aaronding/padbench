<!--
  How the chosen pad is drawn (docs/plan.md, Pad tools): in the pad tools, a button, Layout, whose
  tooltip names the choice, and which opens the choices: each layout, and under them the label set
  it is drawn with. Both are remembered for the device. On a phone the button keeps only its icon,
  its name in its tooltip and for screen readers. As `change`, in the pad's What it is
  (Identity.svelte), the choice is named, "Pad · Xbox", and the same choices open from Change after
  it.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { LAYOUTS, type Layout } from '../pad/layouts';
  import Menu from './Menu.svelte';
  import { getScreen, type Drawn } from './screen-state.svelte';

  let {
    info,
    drawn,
    change = false
  }: {
    info: DeviceInfo;
    drawn: Drawn;
    /** Named, with Change after it, rather than the pad tools' Layout. */
    change?: boolean;
  } = $props();

  const screen = getScreen();
  const id = $props.id();

  const layoutName: Record<Layout, () => string> = {
    pad: m.layout_pad,
    'fight-pad': m.layout_fight_pad,
    arcade: m.layout_arcade,
    leverless: m.layout_leverless,
    'leverless-keys': m.layout_leverless_keys
  };

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  /** The choice, as the tooltip names it: the layout, and its label set. */
  const current = $derived(
    m.layout_with_labels({
      layout: layoutName[drawn.layout](),
      labels: labelSetName[drawn.labels]()
    })
  );

  function choose(change: Partial<Pick<Drawn, 'layout' | 'labels'>>, done: () => void): void {
    screen.setDrawn(info, change);
    done();
  }
</script>

{#snippet choices(done: () => void)}
  {#each LAYOUTS as layout (layout)}
    <li>
      <button
        type="button"
        aria-pressed={drawn.layout === layout}
        onclick={() => choose({ layout }, done)}
      >
        {layoutName[layout]()}
      </button>
    </li>
  {/each}
  <li><hr /></li>
  <li class="labels">
    <span class="heading" id="{id}-labels">{m.toolbar_labels()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-labels">
      {#each LABEL_SETS as set (set)}
        <button
          type="button"
          aria-pressed={drawn.labels === set}
          onclick={() => choose({ labels: set }, done)}
        >
          <span class="bold-width" data-text={labelSetName[set]()}>{labelSetName[set]()}</span>
        </button>
      {/each}
    </div>
  </li>
{/snippet}

{#if change}
  <span data-layout-name>{current}</span>
  <span class="change">
    <Menu label={m.device_layout_change_label()} data-layout-change="">
      {#snippet button()}{m.device_layout_change()}{/snippet}
      {#snippet items(done)}{@render choices(done)}{/snippet}
    </Menu>
  </span>
{:else}
  <Menu class="tool" label={m.toolbar_layout()} title={current} end data-layout-picker="">
    {#snippet button()}
      <Icon name="layout" /><span class="label">{m.toolbar_layout()}</span>
    {/snippet}
    {#snippet items(done)}{@render choices(done)}{/snippet}
  </Menu>
{/if}

<style>
  @layer components {
    /* The label sets, a row of segments under the layouts, with their name over them. */
    .labels {
      display: grid;
      gap: 6px;
      padding-block: 4px 6px;
      padding-inline: 10px;
    }

    .heading {
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .segments {
      display: flex;
    }

    .segments > button {
      flex: 1;
      padding-inline: 6px;
      white-space: nowrap;
    }

    /* Change, after the choice's name on its line, as What it is puts Forget and Use WebHID after
       the source's: a line high, as tall as a finger needs, over the row's padding. Its choices
       keep the menu's own weight, not the row's. */
    .change {
      display: inline-flex;
      vertical-align: top;
      margin-inline-start: 0.6em;
      font-weight: normal;
    }

    .change :global(.menu-wrap > button) {
      --cut-control: 0px;
      min-block-size: 24px;
      margin-block: -3px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: inherit;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .change :global(.menu-wrap > button:hover) {
      background: none;
      text-decoration-thickness: 2px;
    }
  }
</style>
