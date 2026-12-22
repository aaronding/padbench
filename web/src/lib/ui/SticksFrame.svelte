<!--
  The Sticks card's frame (docs/plan.md, The cards): its head, its title with its "?" beside it and
  what the card does at its end, and its body: the left stick's circle, with a line under it for
  where the stick is, its figures, the figures' names between the two sticks' in small capitals,
  each with its "?" once a pad's sticks show, Average error as Avg error, then the right stick's
  figures and circle, each column no wider than its longest figure, or on a phone, and two to a row
  under the drawing (Cards.svelte), the two circles over the figures, each stick's under its own;
  and under them all, where the figures need it, a note across the card, in the page's own
  direction. The same whether it shows a pad's sticks (SticksCard.svelte) or waits for
  one, in the row before any pad (Cards.svelte), the lines under its circles empty, so the row
  keeps its shape when a pad comes. Left to right in every language, as the pad is, its words in
  the page's own direction.
-->
<script lang="ts" module>
  export type StickSide = 'left' | 'right';
  /** The figures, in order. */
  export const FIGURES = ['drift', 'error', 'edge'] as const;
  export type Figure = (typeof FIGURES)[number];
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';

  let {
    sides = ['left', 'right'],
    circle,
    reading,
    figure,
    name,
    actions,
    note,
    waiting = false,
    stacked = false
  }: {
    /** The sticks the pad has, left first. */
    sides?: readonly StickSide[];
    /** A stick's circle, in a box the frame sizes. */
    circle: Snippet<[StickSide]>;
    /** What the line under a stick's circle says, kept one line high whatever it says. */
    reading?: Snippet<[StickSide]>;
    /** A stick's cell for a figure, a `td`. */
    figure: Snippet<[StickSide, Figure]>;
    /** What follows a figure's name: its "?", once a pad's sticks show. */
    name?: Snippet<[Figure]>;
    /** What follows the card's title: its "?", and what the card does, at the head's end. */
    actions?: Snippet;
    /** What the note under the sticks says, where their figures need one. */
    note?: Snippet;
    /** Whether it waits for a pad, with no pad's sticks to show. */
    waiting?: boolean;
    /** Whether its circles stand over its figures, as two to a row under the drawing. */
    stacked?: boolean;
  } = $props();

  const id = $props.id();
  const textDir = getTextDirection(getLocale());

  const NAMES: Record<Exclude<Figure, 'error'>, () => string> = {
    drift: m.stick_drift,
    edge: m.stick_edge
  };
</script>

{#snippet stick(side: StickSide)}
  <div class="circle {side}">
    {@render circle(side)}
    <div class="reading" data-reading={side}>{@render reading?.(side)}</div>
  </div>
{/snippet}

<section
  class="sticks-card cut"
  class:stacked
  aria-labelledby="{id}-title"
  data-tile={waiting ? undefined : 'sticks'}
>
  <div class="head">
    <h3 id="{id}-title">{m.tile_sticks()}</h3>
    {@render actions?.()}
  </div>
  <!-- Left to right whatever the page's direction, as the pad is. -->
  <div class="body" dir="ltr">
    {#if sides.includes('left')}{@render stick('left')}{/if}
    <!-- Each stick's figures beside its circle, their names between the two. -->
    <table class="figures">
      <thead class="visually-hidden">
        <tr>
          {#if sides.includes('left')}<th scope="col" dir={textDir}>{m.stick_left()}</th>{/if}
          <td></td>
          {#if sides.includes('right')}<th scope="col" dir={textDir}>{m.stick_right()}</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each FIGURES as row (row)}
          <tr>
            {#if sides.includes('left')}{@render figure('left', row)}{/if}
            <th scope="row" dir={textDir}>
              {#if row === 'error'}
                <!-- "Avg error", where "Average error" is for screen readers. -->
                <span class="visually-hidden">{m.sticks_error()}</span><span aria-hidden="true"
                  >{m.sticks_error_short()}</span
                >
              {:else}
                {NAMES[row]()}
              {/if}
              {@render name?.(row)}
            </th>
            {#if sides.includes('right')}{@render figure('right', row)}{/if}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if sides.includes('right')}{@render stick('right')}{/if}
  </div>
  {#if note}<p class="note" data-sticks-note>{@render note()}</p>{/if}
</section>

<style>
  @layer components {
    /* Cut corners, drawn behind the card (see components.css). */
    .sticks-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      align-content: start;
      gap: 4px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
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

    /* The circles at each end, the figures between them. */
    .body {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    /* As the cards size it, from the stage alone, never from the figures or the line under it. */
    .circle {
      flex: none;
      inline-size: var(--circle, 7rem);
    }

    /* One line, kept while the stick rests, so nothing moves as what it says comes and goes:
       centred under the circle, even where it is wider than the circle, which it never widens,
       and drawn up into the foot of the circle's box, which the circle leaves empty below its
       cross, so it stands close under it. */
    .reading {
      display: flex;
      justify-content: center;
      block-size: 1lh;
      margin-block-start: -5px;
      font-size: 11.5px;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .figures {
      flex: none;
      border-collapse: collapse;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
    }

    .figures th,
    .figures :global(td) {
      padding-block: 1px;
      padding-inline: 4px;
      white-space: nowrap;
    }

    /* The figures' names between the two sticks', small and in capitals, as the cards' titles
       are. */
    .figures tbody th {
      padding-inline: 8px;
      font-size: 10px;
      font-weight: 650;
      letter-spacing: 0.05em;
      text-align: center;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* Each stick's column as wide as its longest figure, the reach, "100%–115%", or the hint to
       rotate the stick, and no wider, so nothing it says moves the circles and the card takes no
       more room than its figures need; each set against the names. Every figure keeps to one
       line, so the rows stand close. */
    .figures :global(td) {
      inline-size: 5.5rem;
      min-inline-size: 5.5rem;
      max-inline-size: 5.5rem;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .figures :global(td.left) {
      text-align: end;
    }

    .figures :global(td.right) {
      text-align: start;
    }

    /* Why the figures are estimates, where they are, across the card under them. */
    .note {
      margin: 0;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    /* Two to a row under the drawing, the two circles side by side over the figures, each stick's
       under its own, as on a phone, and the three columns of figures of one width, so each figure
       keeps to its line. */
    .stacked .body {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-areas:
        'left right'
        'figures figures';
      justify-items: center;
      align-self: center;
      gap: 4px 8px;
    }

    /* A little smaller than at the figures' sides, so a column beside the drawing keeps its three
       cards on a laptop's screen. */
    .stacked .circle {
      inline-size: min(var(--circle, 7rem), 6.25rem);
    }

    .stacked .circle.left {
      grid-area: left;
    }

    .stacked .circle.right {
      grid-area: right;
    }

    .stacked .figures {
      grid-area: figures;
      justify-self: stretch;
      table-layout: fixed;
    }

    .stacked .figures tbody th {
      padding-inline: 4px;
    }

    .stacked .figures :global(td) {
      inline-size: auto;
      min-inline-size: 0;
      max-inline-size: none;
    }

    /* On a phone held sideways, in a column beside the drawing as wide as the figures need: each
       stick's as wide as its longest figure, the hint to rotate the stick, as at the circles'
       sides, less the room on its outer side, which the card's padding gives, and the names
       between them with less room around them, so every figure keeps to one line and the column
       takes no more of the screen than that. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .stacked .figures {
        table-layout: auto;
      }

      :global(:where(:root[data-phone])) .stacked .figures :global(td) {
        inline-size: 5.25rem;
        min-inline-size: 5.25rem;
        max-inline-size: 5.25rem;
      }

      :global(:where(:root[data-phone])) .stacked .figures :global(td.left) {
        padding-inline-start: 0;
      }

      :global(:where(:root[data-phone])) .stacked .figures :global(td.right) {
        padding-inline-end: 0;
      }

      :global(:where(:root[data-phone])) .stacked .figures tbody th {
        padding-inline: 4px;
      }
    }

    @media (orientation: portrait) {
      /* On a phone, the two circles side by side over the figures, each stick's under its own. */
      :global(:where(:root[data-phone])) .body {
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-areas:
          'left right'
          'figures figures';
        justify-items: center;
        gap: 4px 8px;
      }

      :global(:where(:root[data-phone])) .circle.left {
        grid-area: left;
      }

      :global(:where(:root[data-phone])) .circle.right {
        grid-area: right;
      }

      :global(:where(:root[data-phone])) .figures {
        grid-area: figures;
        justify-self: stretch;
      }

      :global(:where(:root[data-phone])) .figures :global(td) {
        inline-size: auto;
        min-inline-size: 0;
        max-inline-size: none;
      }
    }
  }
</style>
