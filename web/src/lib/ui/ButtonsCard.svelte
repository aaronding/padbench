<!--
  The Buttons card, among the cards beside the drawing and under it (docs/plan.md, The cards), for
  every controller, in its frame (ButtonsFrame.svelte): beside its title its "?", which says what
  the tiles, chatter and the press times show, with Read more to Help's Buttons article, so the
  card carries no notes; under it a tile for each of
  the pad's controls, in the screen's order and the label set it is drawn with, dashed until the
  control is first pressed and solid in the accent, its label too, from then on. A held control's
  tile is filled, bold and ringed, so its state has a cue that is not colour, and where the source
  counts chatter, one that chattered is ringed in the bad colour, with a mark; the Raw tab lists
  every bounce (BounceList.svelte). A trigger the stage draws a meter beside (meters.ts) says how
  far it is pulled in its tile, as a fill and, while it reads above 0%, a percentage at its foot,
  drawn as the meters are. Nothing is counted in words, and how long each press was held shows on
  the stage, by the control (PressTimes.svelte). A tile never changes its size, so a press never
  moves the others. A tile is a button: a click, or Enter or Space, rings its control on the drawing
  for a moment, so a label here is found on the pad; the tiles are one stop for Tab, and the arrow
  keys move between them as they are laid out, Home and End to either end. It is the screen reader's
  view of the drawing: each tile says its control, whether it is held or not yet pressed, whether it
  chattered, and how long its latest press was held.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { EXPLAINED } from '$lib/help/explain';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ButtonsFrame from './ButtonsFrame.svelte';
  import ControlLabel from './ControlLabel.svelte';
  import Explain from './Explain.svelte';
  import { meter } from './meters';
  import { pressTimeFormat } from './press-times';
  import { stageMeters } from './stage-meters';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const screen = getScreen();
  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const said = new Intl.ListFormat(getLocale(), { type: 'unit', style: 'short' });
  const pressTime = pressTimeFormat();

  const info = $derived(controller.info);
  /** The family whose words the pad prints, for its buttons' names. */
  const printed = $derived(screen.recognise(info).printed);
  const rows = $derived(shownControls(info));
  /** Whether the source reads often enough for chatter, and to time a press finer than a frame. */
  const chatters = $derived(countsChatter(info.capabilities.buttonChanges));
  /** The triggers the stage draws a meter beside, by their axes' indices: their tiles say how far
   * each is pulled, and say no press times, since a press is only how fast it is pulled. */
  const metered = $derived(new Set(stageMeters(controller, screen).map(({ index }) => index)));
  /** What the tiles show of the stats, which moves on with each press and each timed release: the
   * controls seen, their bounces, and how long each one's latest press was held. */
  const counts = $derived.by(() => {
    void controller.version;
    const { presses, bounces, timed } = controller.stats;
    return {
      seen: new Set(presses.keys()),
      bounces: new Map(bounces),
      latest: new Map([...timed].map(([id, kept]) => [id, kept[0].us]))
    };
  });
  const held = (row: (typeof rows)[number]) =>
    row.kind === 'button' ? controller.pressed[row.index] : controller.triggers[row.index];

  let list: HTMLUListElement;

  /** The tile Tab stops at, the one last chosen or moved to. */
  let current = $state(0);

  /** Rings a tile's control on the drawing. */
  function locate(at: number, control: string): void {
    current = at;
    screen.locate(info.id, control);
  }

  /** Moves between the tiles by the arrow keys, one across, or a row up or down as the grid lays
   * them out, and with Home and End to either end. */
  function move(event: KeyboardEvent, at: number): void {
    const items = [...list.children] as HTMLElement[];
    const across = items.filter((item) => item.offsetTop === items[0].offsetTop).length;
    const back = getComputedStyle(list).direction === 'rtl';
    const moves: Record<string, number> = {
      ArrowRight: back ? at - 1 : at + 1,
      ArrowLeft: back ? at + 1 : at - 1,
      ArrowDown: at + across,
      ArrowUp: at - across,
      Home: 0,
      End: items.length - 1
    };
    const to = moves[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to >= items.length) return;
    current = to;
    items[to].querySelector('button')?.focus();
  }
</script>

{#snippet head()}
  <Explain explanation={EXPLAINED.buttons} />
  <button type="button" class="link reset" onclick={() => controller.resetButtons()}>
    {m.sticks_reset()}
  </button>
{/snippet}

<!-- A control's tile: its label, and a metered trigger's pull; to screen readers, its label and
     its state in words. -->
{#snippet tile(row: (typeof rows)[number], at: number)}
  {@const { kind, index, control } = row}
  {@const text = deviceLabel(control, { labels, printed })}
  {@const pressed = held(row) === true}
  {@const seen = pressed || counts.seen.has(control.id)}
  {@const chattered = chatters && (counts.bounces.get(control.id) ?? 0) > 0}
  {@const pull = kind !== 'button' && metered.has(index)}
  {@const latest = pull ? undefined : counts.latest.get(control.id)}
  <li
    class="tile"
    data-control={control.id}
    data-pressed={pressed}
    data-seen={seen}
    class:chattered
    title={text}
  >
    <button
      type="button"
      tabindex={at === Math.min(current, rows.length - 1) ? 0 : -1}
      onclick={() => locate(at, control.id)}
      onkeydown={(event) => move(event, at)}
    >
      <span class="name" aria-hidden="true"><ControlLabel id={control.id} {text} {labels} /></span>
      {#if pull}
        <!-- It follows the pull every frame, as the meters do. -->
        <span
          class="pull num"
          aria-hidden="true"
          data-pull={control.id}
          {@attach meter(() => controller, index, percent)}
          ><i class="fill"></i><span class="value"
            ><span class="live-figure">{percent.format(0)}</span></span
          ></span
        >
      {/if}
      <span class="visually-hidden" data-said
        >{said.format([
          text,
          ...(pressed ? [m.button_pressed()] : seen ? [] : [m.buttons_tile_not_yet()]),
          ...(chattered ? [m.buttons_tile_chattered()] : []),
          ...(latest === undefined
            ? []
            : [m.buttons_tile_latest({ time: pressTime(latest, chatters) })])
        ])}</span
      >
    </button>
  </li>
{/snippet}

{#snippet shown()}
  <ul class="tiles buttons" aria-label={m.controller_buttons({ name })} bind:this={list}>
    {#each rows as row, at (row.control.id)}
      {@render tile(row, at)}
    {/each}
  </ul>
{/snippet}

<ButtonsFrame {head} {shown} />

<style>
  @layer components {
    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .reset {
      margin-inline-start: auto;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    /* A tile is a block here, so the button over the whole of it is laid out on its own: what a
       press changes in it, its label's bold and what screen readers hear, lays out only the
       button, not the tiles around it. (Before any pad, a tile with no button keeps ButtonsFrame's
       grid, which centres its label.) */
    .buttons .tile {
      display: block;
    }

    /* The button a tile is, over the whole of it, clear, so the tile and a trigger's pull show
       through; its focus ring inside it, since the tile cuts off what lies past its edge. */
    .tile > button {
      --cut-control: 0px;
      position: absolute;
      inset: 0;
      display: grid;
      place-content: center;
      justify-items: center;
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      contain: strict;
    }

    .tile > button:hover {
      background: color-mix(in oklab, var(--accent) 10%, transparent);
    }

    .tile > button:focus-visible {
      outline-offset: -3px;
    }

    /* A held control's tile: lit as its control is on the drawing, filled in the drawing's vivid
       lit colour with a crisp contrast ring and dark label, and bold, so it leaps out clearly over
       both untested and previously seen tiles. */
    .buttons .tile[data-pressed='true'] {
      border-style: solid;
      border-color: var(--accent-text);
      background: var(--pad-lit);
      color: var(--pad-lit-label);
      box-shadow:
        inset 0 0 0 1px color-mix(in oklab, var(--pad-lit-label) 36%, transparent),
        0 0 10px color-mix(in oklab, var(--pad-lit) 55%, transparent);
    }

    .tile[data-pressed='true'] .name {
      font-weight: 800;
    }

    /* A control that chattered, which is rare: its tile ringed in the bad colour, with a mark at
       its corner, so it is told by more than colour. */
    .tile.chattered {
      border-color: var(--bad);
      box-shadow: inset 0 0 0 1px var(--bad);
    }

    .tile.chattered::after {
      content: '';
      position: absolute;
      inset-block-start: 2px;
      inset-inline-end: 2px;
      inline-size: 0;
      block-size: 0;
      border-block-start: 6px solid var(--bad);
      border-inline-start: 6px solid transparent;
    }

    /* A metered trigger's pull, drawn as its meter on the stage is: a fill from the tile's foot,
       behind the label, and its percentage at the foot, only while it reads above 0%, so the
       label stays where every other tile's is. */
    .pull {
      position: absolute;
      inset: 0;
      z-index: -1;
      display: grid;
      align-items: end;
      justify-items: center;
      padding-block-end: 1px;
      font-size: 9.5px;
      font-weight: 600;
      line-height: 1.2;
      color: var(--text-muted);
    }

    /* The fill, scaled from the foot as the meters' are, by a transform set on it each frame
       (meters.ts), behind the percentage. */
    .pull .fill {
      position: absolute;
      inset: 0;
      z-index: -1;
      background: color-mix(in oklab, var(--pad-lit) 50%, transparent);
      border-block-start: 1.5px solid var(--accent);
      transform-origin: bottom;
      transform: scaleY(0);
    }

    /* The percentage, in a box as wide as the widest it says, laid out alone. */
    .pull .value {
      --figure-width: 4.5ch;
      text-align: center;
    }

    .pull:not(.pulled) .value {
      visibility: hidden;
    }

    @media (forced-colors: active) {
      .buttons .tile[data-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
        box-shadow: none;
      }

      .tile.chattered::after {
        border-block-start-color: CanvasText;
      }
    }
  }
</style>
