<!--
  On the drawing, the label sets a pad or a board can be drawn with, Xbox, PlayStation and
  Nintendo, as a row of segments (docs/plan.md, The stage), centred on its top edge: on a pad or a
  fight pad above its body, between the shoulders; on an arcade stick or a leverless board on its
  case's rim, above the small buttons. At the top, since the stage's notices sit over the drawing's
  foot, and the layout notice asks after the labels. Not on a pad drawn as itself, whose drawing
  prints its own labels. What a segment sets is the label set remembered for the device, with its
  layout, which Layout chooses.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getScreen, type Drawn } from './screen/screen-state.svelte';

  let { info, drawn }: { info: DeviceInfo; drawn: Drawn } = $props();

  const screen = getScreen();

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };
  /** What a small drawing shows of a set's name, so the row keeps between a pad's shoulders:
   * PlayStation as PS, the others whole. */
  const shortName: Record<LabelSet, () => string> = {
    ...labelSetName,
    playstation: m.labels_playstation_short
  };
</script>

{#if !drawn.skin}
  <div class="label-sets segments" role="group" aria-label={m.toolbar_labels()} data-on-drawing="">
    {#each LABEL_SETS as set (set)}
      <button
        type="button"
        aria-pressed={drawn.labels === set}
        aria-label={labelSetName[set]()}
        onclick={() => screen.setDrawn(info, { labels: set })}
      >
        <span class="bold-width long" data-text={labelSetName[set]()}>{labelSetName[set]()}</span>
        <span class="bold-width short" data-text={shortName[set]()}>{shortName[set]()}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  @layer components {
    /* Placed on the drawing, which never mirrors: centred on its top edge, over a pad's
       connection and battery or a board's small buttons. Press times stand clear of it. */
    .label-sets {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 50%;
      translate: -50% 0;
      z-index: 1;
      direction: ltr;
      font-size: 12px;
    }

    .label-sets > button {
      min-block-size: 28px;
      padding-inline: 8px;
      white-space: nowrap;
    }

    .short {
      display: none;
    }

    /* On a small drawing, as a phone's, the row keeps between a pad's shoulders. */
    @container (inline-size < 30rem) {
      .label-sets {
        font-size: 10.5px;
      }

      .label-sets > button {
        min-block-size: 24px;
        padding-inline: 6px;
      }

      .long {
        display: none;
      }

      .short {
        display: inline-grid;
      }
    }
  }
</style>
