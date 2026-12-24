<!--
  The Buttons card's frame (docs/plan.md, The cards): its head, the title then its "?" beside it,
  and under it a tile for each control, as many to a row as fit, all of one size whatever they
  say, so they line up and a press never moves them. A tile is dashed until its control is first
  pressed and solid in a lighter line of the accent, its label in the accent, from then on; held,
  it is lit as on the drawing (ButtonsCard.svelte). The same whether it shows a pad's
  buttons (ButtonsCard.svelte) or waits for one (Cards.svelte), with a standard pad's controls, all
  dashed.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';

  let {
    head,
    shown,
    waiting = false
  }: {
    /** What the head holds after the title. */
    head?: Snippet;
    /** The tiles. */
    shown: Snippet;
    /** Whether it waits for a pad, with no pad's buttons to show. */
    waiting?: boolean;
  } = $props();

  const id = $props.id();
</script>

<section
  class="buttons-card cut"
  aria-labelledby="{id}-title"
  data-tile={waiting ? undefined : 'buttons'}
>
  <div class="head">
    <h3 id="{id}-title">{m.tile_buttons()}</h3>
    {@render head?.()}
  </div>
  {@render shown()}
</section>

<style>
  @layer components {
    /* Cut corners, drawn behind the card (see components.css). Contained as a container of its own
       width is, so its tiles never widen its column, but no container: nothing in it queries the
       card's size, and Chrome can drop a container's ::before and ::after, which draw the frame,
       as the cards change arrangement, leaving the tiles bare on the stage until the page loads
       again. */
    .buttons-card {
      contain: inline-size layout style;
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 6px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
      min-inline-size: 0;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* The tiles, as many to a row as fit, each of one size whatever it says. */
    .buttons-card :global(.tiles) {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr));
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* Dashed, as what is still to come; a label too long for its tile is cut short, and said in
       full in its tooltip and to screen readers. */
    .buttons-card :global(.tile) {
      position: relative;
      isolation: isolate;
      display: grid;
      place-content: center;
      justify-items: center;
      block-size: 2.375rem;
      min-inline-size: 0;
      overflow: hidden;
      border: 1px dashed var(--border);
      font-size: 13px;
      font-weight: 650;
      line-height: 1.15;
      white-space: nowrap;
      color: var(--text-muted);
    }

    /* Solid accent border, soft tint fill and bottom accent bar once its control has been pressed,
       so tested controls stand clearly apart from untested dashed ones while leaving actively held
       controls brightest. */
    .buttons-card :global(.tile[data-seen='true']) {
      border-style: solid;
      border-color: var(--accent);
      background: color-mix(in oklab, var(--surface), var(--accent-fill) 18%);
      box-shadow: inset 0 -2px 0 var(--accent);
      color: var(--accent-text);
    }

    .buttons-card :global(.tile .name) {
      max-inline-size: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .buttons-card :global(.tile svg) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* On a phone held upright, narrower tiles, so a standard pad's take two rows. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .buttons-card :global(.tiles) {
        grid-template-columns: repeat(auto-fill, minmax(2rem, 1fr));
      }
    }

    /* On a phone held sideways, a column beside the drawing: three tiles a row, so Sticks beside
       it has the room its figures need; four, five or six a row for a pad with more controls, so
       the card keeps to the stage's height; the tiles as tall as six rows leave. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .buttons-card :global(.tiles) {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      :global(:where(:root[data-phone])) .buttons-card :global(.tiles:has(> :nth-child(19))) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }

      :global(:where(:root[data-phone])) .buttons-card :global(.tiles:has(> :nth-child(25))) {
        grid-template-columns: repeat(5, minmax(0, 1fr));
      }

      :global(:where(:root[data-phone])) .buttons-card :global(.tiles:has(> :nth-child(31))) {
        grid-template-columns: repeat(6, minmax(0, 1fr));
      }

      :global(:where(:root[data-phone])) .buttons-card :global(.tile) {
        block-size: clamp(1.5rem, (100cqb - 4.25rem) / 6 - 4px, 2.375rem);
      }
    }
  }
</style>
