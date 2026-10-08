<!--
  The cards beside the drawing and under it (docs/plan.md, The cards):
    - Buttons, for every controller: a tile for each control, dashed until it is first pressed,
      ringed where it chattered, and a metered trigger's saying how far it is pulled
      (ButtonsCard.svelte);
    - Sticks, for a pad with sticks: the stick circles beside their figures (SticksCard.svelte);
    - Opposite directions, for a pad drawn as a leverless board, or the keyboard, with a d-pad: what
      it does with opposite directions held together, and the way to the SOCD check
      (SocdCard.svelte), in the Sticks card's place, or for a pad with sticks too, under Buttons;
    - Polling rate, where the source counts a rate, through WebHID and the app's engine: the rate,
      the intervals between reports and their histogram (RateCard.svelte);
    - Motion, where the source reads the motion sensors: the 3D pad with the sensors' arrows, and
      their traces beside it or under it (MotionCard.svelte).
  Polling rate and Motion are what WebHID and the app add, so they are marked in the violet that
  marks those, since they show what most testers cannot. Each card links to Help's article on what it shows, and
  none opens a tab.

  On a stage wider than a phone's, a pad's cards are the stage's own, each placed in its area there
  (Stage.svelte): for a pad with Polling rate or Motion, in one row at the stage's foot where the
  four fit, Sticks, its circles over its figures, Buttons and Polling rate, each 19rem wide, or
  18rem where the row needs it, and Motion, wide enough for its traces beside its pad, all one
  height; beside the drawing where the stage is too short for them at its foot, Sticks, its circles
  over its figures, over Buttons in a stack of their own, and Polling rate under them, and so they
  come in that order, and Motion under the drawing, as wide as it, level with Polling rate and as
  tall; elsewhere under it, two to a row where two fit side by side, in a block of their own at the
  stage's foot, in its middle, each 19rem wide, Sticks, its circles over its figures, beside
  Buttons, and Polling rate beside Motion, each row's two one height, a card alone in its row across
  both, or one under another, Buttons first, each as wide as the Sticks card. That width, which its
  circles and figures set, is what the stage is told, and beside the drawing, how tall Sticks over
  Buttons stand. Each card is as tall as what it shows, and the stage scrolls when they need more
  room than the window leaves; the drawing's size follows them only two to a row or in one, where it
  takes the height they leave. The stage's panels' cards, the light test's, the trigger test's and
  the motor test's, which the stage hands them, stand among them while they show, Polling rate and
  Motion stepping aside, and come first, right under the drawing: in one row, ahead of Sticks and
  Buttons, the first as wide as Motion and a second as Polling rate; two to a row, over Sticks and
  Buttons, the first across both columns or two side by side, and where the first needs both columns
  and a second comes, one under the other, Sticks and Buttons stepping aside; beside the drawing,
  the first under it, in Motion's place, and a second under Buttons, in Polling rate's; and one
  under another and on a phone, over the other cards. On a phone they stand one under another in the
  Overview, each across it. Before any pad, Buttons shows a standard pad's controls as dashed tiles,
  the Sticks card empty circles and the others a dash, two to a row as for a pad with sticks, as
  most have, where Buttons keeps six tiles a row beside Sticks; on the website's landing, the four
  stand side by side instead, each saying what it will show.
-->
<script lang="ts" module>
  import type { Snippet } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';

  /** A card of the stage's panels, which the stage hands the cards to stand among them: the light
   * test's, the trigger test's or the motor test's, and whether it needs a wide place, as the
   * trigger test's two parts side by side do. */
  export interface PanelCard {
    key: 'light' | 'triggers' | 'motors';
    wide: boolean;
    card: Snippet;
  }

  /** Whether a pad has a stick, and so the Sticks card. */
  function sticked(info: DeviceInfo): boolean {
    return (['left', 'right'] as const).some(
      (side) =>
        info.axes.some((axis) => axis.id === `${side}x`) &&
        info.axes.some((axis) => axis.id === `${side}y`)
    );
  }
</script>

<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { deviceLabel } from '$lib/model/labels';
  import { takesSocdCheck } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import ButtonsFrame from '../ButtonsFrame.svelte';
  import ControlLabel from '../ControlLabel.svelte';
  import { laterParts } from '../later.svelte';
  import SticksFrame, { type Figure, type StickSide } from '../SticksFrame.svelte';
  import { nameOf } from '../names';
  import { getScreen } from './screen-state.svelte';

  /** A standard pad's controls, by their Xbox labels, as the empty pad is drawn: what the Buttons
   * card shows as dashed tiles before any pad. */
  const STANDARD = [
    ...(
      [
        'south',
        'east',
        'west',
        'north',
        'left_shoulder',
        'right_shoulder',
        'back',
        'guide',
        'start',
        'left_stick',
        'right_stick',
        'dpad_up',
        'dpad_down',
        'dpad_left',
        'dpad_right'
      ] as const
    ).map((id) => ({ id, text: deviceLabel({ id }, { labels: 'xbox' }) })),
    ...(['left_trigger', 'right_trigger'] as const).map((id) => ({
      id,
      text: deviceLabel(
        { id, raw: '', min: 0, max: 1, center: 0, inverted: false },
        { labels: 'xbox' }
      )
    }))
  ];

  /** The chosen controller; with none, the cards wait, each with a dash, or where `about` is set,
   * as on the website's landing, saying what it will show. What follows reads the controller only
   * while there is one, since a derived value is worked out only when read. */
  let {
    controller: given,
    about = false,
    lined = false,
    beside = false,
    paired = false,
    panels = [],
    column = $bindable(0),
    top = $bindable(0)
  }: {
    controller?: Controller;
    about?: boolean;
    /** Whether the stage stands the cards in one row under the drawing, Sticks, its circles over
     * its figures, then Buttons, Polling rate and Motion. */
    lined?: boolean;
    /** Whether the stage stands the cards beside the drawing, Sticks over Buttons. */
    beside?: boolean;
    /** Whether it stands them under the drawing two to a row, Sticks beside Buttons, its circles
     * over its figures. */
    paired?: boolean;
    /** The cards of the stage's panels that show, the light test's, the trigger test's or the
     * motor test's, the first and any second, which stand in Motion's place and Polling rate's,
     * those two stepping aside. */
    panels?: PanelCard[];
    /** The cards' column's width in pixels, the Sticks card's, or 0 for a pad without sticks,
     * whose column is a card's own width, or until it is known. */
    column?: number;
    /** Beside the drawing, how tall Sticks over Buttons stand, in pixels, which the drawing beside
     * them takes where Motion stands under it; 0 elsewhere. */
    top?: number;
  } = $props();
  const controller = $derived(given as Controller);

  const controllers = getControllers();
  const screen = getScreen();
  /** The cards come with what only a pad shows, which a controller here has already loaded. */
  const parts = $derived(laterParts());

  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));
  /** Whether the pad has a stick, and so the Sticks card. */
  const hasSticks = $derived(sticked(info));

  /** Whether a panel's card shows, and so Polling rate and Motion step aside for it; and whether
   * Sticks and Buttons do too: two to a row, where the first needs both columns and a second
   * comes under it. */
  const panelled = $derived(panels.length > 0);
  const aside = $derived(paired && panels.length === 2 && panels[0].wide);
  /** Whether the pad has Motion's place, where the first panel's card stands beside the drawing
   * rather than in Polling rate's. */
  const motionPlace = $derived(info.motion !== undefined);
  /** Whether Polling rate and Motion show: where the source counts the pad's rate, and reads its
   * motion sensors, as WebHID and the app's engine do, for the pads they can, and the Gamepad API
   * never; and not while a panel's card has their room. */
  const rated = $derived(info.capabilities.reportRate !== 'none' && !panelled);
  const moved = $derived(motionPlace && !panelled);
  /** Whether the pad gets the Opposite directions card: drawn as a leverless board, or the
   * keyboard, whose directions are buttons pressed apart, with a d-pad's four. It stands in the
   * Sticks card's place, which these have no sticks for, or with sticks too, under Buttons. */
  const opposite = $derived(
    (drawn.layout === 'leverless' || drawn.layout === 'leverless-keys' || info.keyboard === true) &&
      takesSocdCheck(info)
  );

  /** Buttons and Sticks, in the order they stand in: Buttons first, one under the other, or
   * beside the drawing, Sticks over Buttons, so a control's first press, which may add a row to
   * Buttons, moves only what is under it, and two to a row or in one, Sticks on the left, as the
   * left stick is. */
  const side = $derived(
    (beside || paired || lined
      ? (['sticks', 'socd', 'buttons'] as const)
      : (['buttons', 'sticks', 'socd'] as const)
    ).filter(
      (card) => card === 'buttons' || (card === 'sticks' ? hasSticks : opposite && !hasSticks)
    )
  );

  /** The width the stage gives the waiting cards, and the Sticks card's, which its circles and
   * figures set. */
  let width = $state(0);
  let sticksWidth = $state(0);
  // The stage is told the cards' column's width as it changes.
  $effect(() => {
    const next = given && hasSticks ? sticksWidth : 0;
    if (column !== next) column = next;
  });
  /** A tile's least width and the gap between tiles in the Buttons card, and that card's padding,
   * as ButtonsFrame.svelte sets them, in rem and pixels; the gap between cards; and how many tiles
   * a row Buttons keeps beside Sticks. */
  const TILE_REM = 2.75;
  const TILE_GAP_PX = 4;
  const PADDING_PX = 24;
  const GAP_PX = 8;
  const BESIDE_STICKS = 6;
  /**
   * Whether the waiting cards stand two to a row, as for a pad with sticks, as most have: where
   * Buttons keeps six tiles a row beside Sticks; otherwise one under another. Only from the width
   * the stage gives them and the Sticks card's, which its circles, sized from the stage alone, and
   * its figures' cells set.
   */
  const twoToARow = $derived.by(() => {
    if (width === 0) return true;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const buttons = BESIDE_STICKS * (TILE_REM * rem + TILE_GAP_PX) - TILE_GAP_PX + PADDING_PX;
    return width >= sticksWidth + GAP_PX + buttons;
  });

  /** The cards waiting for a pad, but Buttons and Sticks, which wait in their own frames: each
   * one's title. */
  const WAITING = [m.tile_rate, m.tile_motion] as const;
  /** The cards on the website's landing: each one's title, and what it will show. */
  const LANDING = [
    [m.tile_buttons, m.tile_buttons_about],
    [m.tile_sticks, m.tile_sticks_about],
    [m.tile_rate, m.tile_rate_about],
    [m.tile_motion, m.tile_motion_about]
  ] as const;
</script>

{#if given}<div
    class="cards placed"
    class:lined
    class:beside
    class:paired
    class:rated
    class:moved
    class:panelled
    class:pair={panels.length === 2}
    class:wide={panels[0]?.wide}
    class:aside
    class:motion-place={motionPlace}
  >
    {#if parts}
      <!-- The panels' cards, first, right under the drawing, or beside it in Motion's place and
           Polling rate's; each pad's its own, so one closing puts back what it set or stops what
           it played. -->
      {#if panelled}
        <div class="panels">
          {#each panels as panel, i (panel.key)}
            <div class="panel" class:first={i === 0} class:second={i > 0} data-panel={panel.key}>
              {@render panel.card()}
            </div>
          {/each}
        </div>
      {/if}
      <!-- Beside the drawing, Sticks over Buttons, in a stack of their own, as tall as they are;
           elsewhere its cards are the stage's own. -->
      <div class="top" class:gone={aside} bind:clientHeight={top}>
        {#each side as card (card)}
          {#if card === 'buttons'}
            <div class="buttons" class:alone={side.length === 1}>
              <parts.ButtonsCard
                {controller}
                labels={drawn.labels}
                name={nameOf(controller, controllers)}
              />
              {#if opposite && hasSticks}
                <parts.SocdCard {controller} />
              {/if}
            </div>
          {:else if card === 'socd'}
            <div class="socd">
              <parts.SocdCard {controller} />
            </div>
          {:else}
            <!-- As wide as its circles and figures, never squeezed, so its width is what they
                 need. -->
            <div class="sticks" bind:offsetWidth={sticksWidth}>
              <parts.SticksCard {controller} stacked={paired || beside || lined} />
            </div>
          {/if}
        {/each}
      </div>
      {#if rated}
        <div class="rate">
          <parts.RateCard {controller} />
        </div>
      {/if}
      {#if moved}
        <div class="motion">
          <parts.MotionCard {controller} labels={drawn.labels} />
        </div>
      {/if}
    {/if}
  </div>
{:else if about}
  <!-- On the website's landing, the four side by side, each saying what it will show. -->
  <div class="cards landing" data-tiles-waiting>
    {#each LANDING as [text, says], i (i)}
      <section class="tile cut" data-waiting>
        <span class="title">{text()}</span>
        <p class="about">{says()}</p>
      </section>
    {/each}
  </div>
{:else}
  <!-- Each waiting with a dash, placed as the cards are for a pad with sticks, as most have. -->
  <div class="cards waiting" class:two={twoToARow} bind:clientWidth={width} data-tiles-waiting>
    <div class="buttons">
      <ButtonsFrame shown={standard} waiting />
    </div>
    <div class="sticks" bind:offsetWidth={sticksWidth}>
      <SticksFrame circle={emptyCircle} figure={dash} waiting />
    </div>
    {#each WAITING as text, i (i)}
      <section class="tile cut" data-waiting>
        <span class="title">{text()}</span>
        <div class="big waiting">—</div>
        <div class="sub"></div>
      </section>
    {/each}
  </div>
{/if}

<!-- The Buttons card before any pad: a standard pad's controls, each a dashed tile. -->
{#snippet standard()}
  <ul class="tiles">
    {#each STANDARD as control (control.id)}
      <li class="tile" data-chip={control.id} title={control.text}>
        <span class="name"><ControlLabel id={control.id} text={control.text} labels="xbox" /></span>
      </li>
    {/each}
  </ul>
{/snippet}

<!-- A stick circle's place, before any pad: its outline, dashed, as the empty pad's is. -->
{#snippet emptyCircle()}
  <div class="empty-circle"></div>
{/snippet}

{#snippet dash(side: StickSide, row: Figure)}
  <td class="{row === 'edge' ? 'edge' : 'num'} {side}">—</td>
{/snippet}

<style>
  @layer components {
    /* Buttons, Sticks, Polling rate and Motion, one under another, each as tall as what it
       shows; on a stage wider than a phone's, a pad's cards are the stage's own (below). The stick
       circles' size, from the stage's own width and height alone (see SticksCard.svelte). */
    .cards {
      --circle: clamp(6rem, min(12cqi, 22cqb), 8.5rem);
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Waiting, two to a row: Buttons beside Sticks, which keeps its own width, and the two others
       under them, since a card's own content never widens its column: each card is a container
       of its own width. */
    .cards.two {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .buttons,
    .socd,
    .rate,
    .motion,
    .panel {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Buttons and Sticks, one under the other; and the panels' cards, which come first, under the
       drawing, as on a narrow stage (Stage.svelte). */
    .top,
    .panels {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Two to a row, where the first panel's card needs both columns and a second comes under it,
       Sticks and Buttons step aside. */
    .top.gone {
      display: none;
    }

    /* As wide as its circles and figures, never squeezed or stretched, so its width is what they
       need. */
    .sticks {
      display: grid;
      justify-self: start;
      inline-size: max-content;
    }

    .empty-circle {
      aspect-ratio: 1;
      border: 1.5px dashed var(--border);
      border-radius: 50%;
    }

    .waiting td {
      color: var(--text-muted);
    }

    /* On the landing, the four side by side. */
    .cards.landing {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-areas: none;
    }

    /* Cut corners, drawn behind the card (see components.css). */
    .tile {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 3px;
      min-inline-size: 0;
      min-block-size: 88px;
      padding-block: 8px 10px;
      padding-inline: 12px;
      container: tile / inline-size;
    }

    .title {
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .big {
      font-size: 20px;
      font-weight: 700;
      line-height: 1.2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .about {
      margin: 2px 0 0;
      font-size: 13px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    /* Two lines, as a pad's cards would take, under the dash. */
    .sub {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      min-block-size: 2lh;
      font-size: 12px;
      color: var(--text-muted);
    }

    .waiting {
      color: var(--text-muted);
    }

    /* On a stage wider than a phone's, a pad's cards are the stage's own grid items, each in its
       area there (Stage.svelte): one under another, each as tall as it is, the panels' cards
       first, under the drawing; or beside the drawing, Sticks over Buttons in a stack of their
       own, level with the drawing's top, and under them Polling rate, beside Motion under the
       drawing, the two one height, or for a pad without Motion, Polling rate under the stack.
       Two to a row or in one, they are a grid or a row of their own at the stage's foot. Beside
       the drawing, the panels' cards stand in Motion's place and Polling rate's; elsewhere, first. */
    @media (min-width: 45em) {
      .placed,
      .top {
        display: contents;
      }

      .panels {
        grid-area: panels;
        gap: 10px;
      }

      .top > .buttons {
        grid-area: buttons;
      }

      .top > .sticks,
      .top > .socd {
        grid-area: sticks;
      }

      .placed > .rate {
        grid-area: rate;
      }

      .placed > .motion {
        grid-area: motion;
      }

      .placed :is(.buttons, .sticks, .socd, .rate, .motion) {
        align-self: start;
      }

      /* Beside the drawing, Sticks over Buttons in a stack of their own, whatever the drawing's
         height, which the stage sets from theirs where Motion stands under it. */
      .placed.beside > .top {
        grid-area: top;
        display: grid;
        align-self: start;
        gap: 10px;
      }

      .placed.beside > .top > * {
        grid-area: auto;
      }

      /* Under the stack and the drawing, Polling rate and Motion, or the panels' cards in their
         places, one height; for a pad without Motion, the cards one under another under the
         stack, in Polling rate's place. */
      .placed.beside :is(.rate, .motion, .panel) {
        align-self: stretch;
      }

      .placed.beside.motion-place > .panels,
      .placed:is(.paired, .lined) > .panels {
        display: contents;
      }

      .placed.beside > .panels {
        grid-area: rate;
      }

      .placed.beside.motion-place .panel.first {
        grid-area: motion;
      }

      .placed.beside.motion-place .panel.second {
        grid-area: rate;
      }

      /* Two to a row, in a block of their own at the stage's foot (Stage.svelte), in its middle:
         each card as wide as the stage's least for a card two to a row, 19rem, or half the room
         where there is less, so they never stretch to the stage's ends; a row for Polling rate
         and Motion only where the pad has them, so the block ends with its cards. */
      .placed.paired {
        display: grid;
        grid-template-columns: repeat(2, min(19rem, (100% - 14px) / 2));
        grid-template-areas: 'sticks buttons';
        justify-content: center;
        gap: 10px 14px;
      }

      .placed.paired:is(.rated, .moved) {
        grid-template-areas:
          'sticks buttons'
          'rate motion';
      }

      /* A panel's card right under the drawing, over Sticks and Buttons, across both columns, or
         two side by side, each in a column; where the first needs both columns and a second
         comes, the two one under the other, Sticks and Buttons stepping aside. */
      .placed.paired.panelled {
        grid-template-areas:
          'first first'
          'sticks buttons';
      }

      .placed.paired.pair:not(.wide) {
        grid-template-areas:
          'first second'
          'sticks buttons';
      }

      .placed.paired.aside {
        grid-template-areas:
          'first first'
          'second second';
      }

      .placed.paired .panel.first {
        grid-area: first;
      }

      .placed.paired .panel.second {
        grid-area: second;
      }

      /* All in one row, where the stage is wide enough for them (Stage.svelte), in its middle:
         each card 19rem wide, as two to a row, or as little as 18rem where the row has less room,
         but Motion, wide enough for its traces beside its pad; all one height. */
      .placed.lined {
        display: flex;
        justify-content: center;
        gap: 10px 14px;
      }

      .placed.lined :is(.buttons, .sticks, .socd, .rate) {
        flex: 0 1 19rem;
        min-inline-size: 18rem;
      }

      .placed.lined > .motion {
        flex: none;
        inline-size: 32rem;
      }

      /* The panels' cards first in the row, ahead of Sticks and Buttons: the first as wide as
         Motion, or where the pad has no Motion and the card needs no more, as Polling rate; a
         second as Polling rate. */
      .placed.lined .panel.first {
        flex: none;
        inline-size: 32rem;
      }

      .placed.lined:not(.motion-place, .wide) .panel.first,
      .placed.lined .panel.second {
        flex: 0 1 19rem;
        inline-size: auto;
        min-inline-size: 18rem;
      }

      .placed:is(.paired, .lined) :is(.buttons, .sticks, .socd, .rate, .motion, .panel) {
        align-self: stretch;
      }

      /* Beside the drawing and two to a row, the Sticks card is as wide as its column, its circles
         over its figures; two to a row, a card alone in its row, Buttons with nothing in the Sticks
         card's place or Polling rate without Motion, is across both columns. */
      .placed:is(.paired, .beside) .sticks {
        justify-self: stretch;
        inline-size: auto;
      }

      /* Under the drawing, Motion is as wide as its column, which the stage makes as wide as the
         drawing with its meters, or as its traces need to stay beside its pad. */
      .placed.beside > .motion {
        justify-self: stretch;
      }

      .placed.paired .buttons.alone,
      .placed.paired:not(.moved) .rate {
        grid-column: 1 / -1;
      }
    }

    @media (max-width: 44.99em) {
      /* One under another, each across the Overview. */
      .cards,
      .cards.two {
        --circle: min(40cqi, 9rem);
        grid-template-columns: minmax(0, 1fr);
      }

      .sticks {
        justify-self: stretch;
        inline-size: auto;
      }

      .cards.landing {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      }

      .tile {
        min-block-size: 60px;
      }

      .big {
        font-size: 16px;
      }
    }
  }
</style>
