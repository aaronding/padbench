<!--
  A message that names controls, with each label drawn by ControlLabel: the message is written
  with LABEL_MARK in place of each label, and `controls` gives them in order. `together` shows the
  labels as a short list on one line: as many whole items as fit, the rest left out.
-->
<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import ControlLabel from './ControlLabel.svelte';
  import { between } from './control-glyph';

  let {
    message,
    controls,
    labels,
    together = false
  }: {
    message: string;
    controls: readonly { id: string; text: string }[];
    labels: LabelSet;
    together?: boolean;
  } = $props();

  const parts = $derived(between(message));
  /** Each label with what runs before it from the one before; the text before the first label
   * and after the last stand apart. */
  const items = $derived(
    controls
      .slice(0, parts.length - 1)
      .map((control, i) => ({ control, before: i > 0 ? parts[i] : '' }))
  );
  const after = $derived(parts.length > 1 ? parts[parts.length - 1] : '');
</script>

{parts[0]}{#if together}<span class="together"
    >{#each items as { control, before }, i (i)}<span class="item"
        >{before}<ControlLabel {...control} {labels} /></span
      >{/each}</span
  >{:else}{#each items as { control, before }, i (i)}{before}<ControlLabel
      {...control}
      {labels}
    />{/each}{/if}{after}

<style>
  @layer components {
    /* One line of whole items, each with the separator before it: an item that does not fit
       goes to a second line, which is hidden, so the list never breaks inside itself. */
    .together {
      display: inline-flex;
      flex-wrap: wrap;
      max-inline-size: 100%;
      block-size: 1lh;
      overflow: hidden;
      vertical-align: bottom;
    }

    .item {
      white-space: pre;
    }
  }
</style>
