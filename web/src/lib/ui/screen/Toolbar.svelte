<!--
  The toolbar, for the chosen controller (docs/plan.md, Toolbar): the layout it is drawn in and
  its label set, which a layout that prints its own letters does without, both remembered for the
  device; and the details panel's button, where the panel opens over the stage. On a phone the
  toolbar sits at the top of the details instead. Vibrate and the light test join it with their
  features.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { LAYOUTS, printsOwnLetters, type Layout } from '../pad/layouts';
  import { getScreen } from './screen-state.svelte';

  /** In the details panel on a phone, which needs no button to open itself. */
  let { inPanel = false }: { inPanel?: boolean } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const id = $props.id();

  const layoutName: Record<Layout, () => string> = {
    pad: m.layout_pad,
    'fight-pad': m.layout_fight_pad,
    retro: m.layout_retro,
    gamecube: m.layout_gamecube,
    arcade: m.layout_arcade,
    leverless: m.layout_leverless,
    'leverless-keys': m.layout_leverless_keys
  };

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  /** The chosen controller's drawing, when it has one: a device read through WebHID with no
   * decoded controls has none. */
  const drawing = $derived.by(() => {
    if (!chosen || screen.all) return undefined;
    const { info } = chosen;
    if (info.buttons.length === 0 && info.axes.length === 0) return undefined;
    return { info, drawn: screen.drawn(info) };
  });
</script>

<div class="toolbar" class:in-panel={inPanel}>
  {#if drawing}
    {@const { info, drawn } = drawing}
    <label class="visually-hidden" for="{id}-layout">{m.toolbar_layout()}</label>
    <select
      id="{id}-layout"
      class="pick"
      data-layout-picker
      value={drawn.layout}
      onchange={(event) => screen.setDrawn(info, { layout: event.currentTarget.value as Layout })}
    >
      {#each LAYOUTS as layout (layout)}
        <option value={layout}>{layoutName[layout]()}</option>
      {/each}
    </select>
    {#if !printsOwnLetters(drawn.layout)}
      <div class="segments" role="group" aria-label={m.toolbar_labels()}>
        {#each LABEL_SETS as set (set)}
          <button
            type="button"
            aria-pressed={drawn.labels === set}
            onclick={() => screen.setDrawn(info, { labels: set })}
          >
            <span class="bold-width" data-text={labelSetName[set]()}>{labelSetName[set]()}</span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}
  {#if !inPanel}
    <span class="spacer"></span>
    <button
      type="button"
      class="icon-button panel-button"
      aria-label={m.details_panel()}
      title={m.details_panel()}
      aria-expanded={screen.panelOpen}
      aria-controls="details"
      onclick={() => (screen.panelOpen = !screen.panelOpen)}
    >
      <Icon name="panel" />
    </button>
  {/if}
</div>

<style>
  @layer components {
    .toolbar {
      grid-area: tool;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      min-block-size: 44px;
      padding-block: 6px;
      padding-inline: 12px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .toolbar.in-panel {
      padding: 0;
      min-block-size: 0;
      border: 0;
    }

    .spacer {
      flex: 1;
    }

    .pick {
      appearance: none;
      min-block-size: 32px;
      padding-inline: 10px 28px;
      border: 1px solid var(--border);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(45deg, transparent 50%, currentColor 50%),
        linear-gradient(-45deg, transparent 50%, currentColor 50%);
      background-size: 5px 5px;
      background-repeat: no-repeat;
      background-position:
        calc(100% - 13px) 55%,
        calc(100% - 8px) 55%;
      color: var(--text);
    }

    /* The arrow sits at the end the text runs to. */
    :global([dir='rtl']) .pick {
      background-position:
        8px 55%,
        13px 55%;
    }

    .panel-button {
      display: none;
    }

    /* On a phone the toolbar's pickers are in the details instead. */
    @media (max-width: 44.99em) {
      .toolbar:not(.in-panel) {
        display: none;
      }
    }

    /* Where the panel opens over the stage, its button opens and closes it. */
    @media (min-width: 45em) and (max-width: 74.99em) {
      .panel-button {
        display: inline-grid;
      }
    }
  }
</style>
