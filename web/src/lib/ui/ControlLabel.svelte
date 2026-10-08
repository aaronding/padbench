<!--
  A control's label in the details and on the cards: PlayStation's symbols, the d-pad's arrows,
  the function buttons' icons and the touchpad's outline drawn as shapes, in place of the text,
  rather than left to the system font (see control-glyph.ts); a label with no shape, such as L1 or
  Select, as text. The text stays in the page for screen readers and for copying.
-->
<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import { labelGlyph } from './control-glyph';
  import Glyph from './pad/Glyph.svelte';

  let { id, text, labels }: { id: string; text: string; labels: LabelSet } = $props();

  const glyph = $derived(labelGlyph(id, text, labels));
</script>

<bdi class="control-label"
  >{#if glyph}<svg viewBox="-10 -10 20 20" aria-hidden="true"
      ><g transform="rotate({glyph.turn}){glyph.name === 'arrow' ? ' translate(0 2)' : ''}"
        ><Glyph name={glyph.name} size={glyph.name === 'arrow' ? 26 : 20} /></g
      ></svg
    >{/if}{#if glyph}<span class="visually-hidden">{text}</span>{:else}{text}{/if}</bdi
>

<style>
  @layer components {
    .control-label {
      position: relative;
      display: inline-flex;
      align-items: center;
      vertical-align: bottom;
    }

    svg {
      flex: none;
      inline-size: 1.1em;
      block-size: 1.1em;
      overflow: visible;
    }

    svg :global(.glyph) {
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    svg :global(.glyph .solid) {
      fill: currentColor;
      stroke: none;
    }
  }
</style>
