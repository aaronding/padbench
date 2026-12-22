<!--
  A "?" beside what needs explaining (docs/plan.md, Help center, From the tester): a measurement,
  a result or a source, or beside a card's title, never inside it, what the card shows. Drawn at 13
  pixels, raised a little, and pressed across 24, WCAG's least target, it opens its explanation in
  place (Explanation.svelte), and closes it pressed again. Screen readers hear its question, "What
  is drift?". While its explanation is open it is drawn filled, its question mark cut out of the
  disc, so its state is told by more than colour; focus rings it as it rings every control. It
  comes with the tester's later parts, never its first paint.
-->
<script lang="ts">
  import type { Explanation } from '$lib/help/explain';
  import { explaining } from './explaining.svelte';

  let { explanation }: { explanation: Explanation } = $props();

  let button = $state<HTMLButtonElement>();
  const open = $derived(button !== undefined && explaining.from === button);

  // A "?" that goes, as a card does when its pad does, takes its explanation with it.
  $effect(() => {
    const own = button;
    return () => {
      if (own && explaining.from === own) explaining.close();
    };
  });
</script>

<button
  type="button"
  class="explain"
  aria-label={explanation.question()}
  aria-haspopup="dialog"
  aria-expanded={open}
  data-explain
  bind:this={button}
  onclick={() => button && explaining.toggle(button, () => explanation)}
  ><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
    ><circle cx="8" cy="8" r="6.5" /><path
      d="M6.2 6.2a1.8 1.8 0 1 1 2.6 1.6c-.5.3-.8.6-.8 1.2v.5M8 11.4v.2"
    /></svg
  ></button
>

<style>
  @layer components {
    /* A 24-pixel target around a 13-pixel mark, uncut, beside the words it explains: smaller than
       they are and raised a little, as a mark beside them, its target and focus ring with it,
       neither of which moves anything around it. */
    .explain {
      --cut-control: 0px;
      translate: 0 -3px;
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: 24px;
      block-size: 24px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      vertical-align: middle;
    }

    .explain:hover {
      background: none;
      color: var(--accent-text);
    }

    /* On pointer devices with hover, keep "?" hidden until the user hovers its card/row/control
       (or focuses/opens it) so the workbench stays visually calm. Touch devices keep it visible. */
    @media (hover: hover) {
      .explain {
        opacity: 0;
        transition:
          opacity 140ms ease,
          color 140ms ease;
      }

      .explain:is(:hover, :focus-visible, [aria-expanded='true']),
      :global(:is(.cut, .choice, dt, dd, li):hover) .explain {
        opacity: 1;
      }
    }

    svg {
      inline-size: 13px;
      block-size: 13px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: square;
    }

    /* Open: the disc filled and the question mark cut out of it, not only another colour. */
    .explain[aria-expanded='true'] {
      color: var(--accent-text);
    }

    .explain[aria-expanded='true'] circle {
      fill: currentColor;
    }

    .explain[aria-expanded='true'] path {
      stroke: var(--surface);
    }

    /* In forced colours, the system's own: the button's text, and open, Highlight. */
    @media (forced-colors: active) {
      svg {
        forced-color-adjust: none;
        stroke: ButtonText;
      }

      .explain[aria-expanded='true'] circle {
        fill: Highlight;
        stroke: Highlight;
      }

      .explain[aria-expanded='true'] path {
        stroke: HighlightText;
      }
    }
  }
</style>
