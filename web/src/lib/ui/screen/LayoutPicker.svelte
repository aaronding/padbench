<!--
  How the chosen pad is drawn, in the pad tools (docs/plan.md, Pad tools): a button, Layout, whose
  tooltip names the choice, and which opens the choices: each layout, and under them, for a layout
  that does not print its own letters, the label set it is drawn with. Both are remembered for the
  device. On a phone the button keeps only its icon, its name in its tooltip and for screen readers.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { LAYOUTS, printsOwnLetters, type Layout } from '../pad/layouts';
  import Menu from './Menu.svelte';
  import { getScreen, type Drawn } from './screen-state.svelte';

  let { info, drawn }: { info: DeviceInfo; drawn: Drawn } = $props();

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

  /** The choice, as the tooltip names it: the layout, and its label set where it takes one. */
  const current = $derived(
    printsOwnLetters(drawn.layout)
      ? layoutName[drawn.layout]()
      : m.layout_with_labels({
          layout: layoutName[drawn.layout](),
          labels: labelSetName[drawn.labels]()
        })
  );

  function choose(change: Partial<Pick<Drawn, 'layout' | 'labels'>>, done: () => void): void {
    screen.setDrawn(info, change);
    done();
  }
</script>

<Menu class="tool" label={m.toolbar_layout()} title={current} end data-layout-picker="">
  {#snippet button()}
    <Icon name="layout" /><span class="label">{m.toolbar_layout()}</span>
  {/snippet}
  {#snippet items(done)}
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
    {#if !printsOwnLetters(drawn.layout)}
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
    {/if}
  {/snippet}
</Menu>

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
      letter-spacing: 0.06em;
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
  }
</style>
