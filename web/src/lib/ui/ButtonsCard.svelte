<!--
  The Buttons card, among the cards beside the drawing and under it (docs/plan.md, The cards), for
  every controller, in its frame (ButtonsFrame.svelte): at its head a link to Help's Buttons
  article, which says what the tiles show, so the card carries no notes; under it a tile for each of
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
  chattered, and how long its latest press was held. Where the source leaves out a control of the
  pad's model, as Safari leaves out every button past 17, or a known issue holds for its buttons
  here (known-issues.ts), a warning sign in the card's head says so in a word for screen readers
  and its tooltip, and opens the Controller tab at what it says of the pad's buttons, so the card
  keeps its shape.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { BUTTONS_HELP } from '$lib/help/entries';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { unreported } from '$lib/model/unreported';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import ButtonsFrame from './ButtonsFrame.svelte';
  import ControlLabel from './ControlLabel.svelte';
  import { issuesOf } from './known-issues';
  import Icon from './Icon.svelte';
  import { meter } from './meters';
  import { pressTimeFormat } from './press-times';
  import { stageMeters } from './stage-meters';
  import { getScreen } from './screen/screen-state.svelte';
  import { intoHelp } from './screen/window';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const screen = getScreen();
  const helpHref = resolve(localizeHref(BUTTONS_HELP) as Pathname);
  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const said = new Intl.ListFormat(getLocale(), { type: 'unit', style: 'short' });
  const pressTime = pressTimeFormat();

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
  /** The family whose words the pad prints, for its buttons' names. */
  const printed = $derived(known.printed);
  /** What the warning sign in the head says, where the source leaves out controls of the pad's
   * model, by name, or a known issue holds for its buttons; none where neither. */
  const flag = $derived.by(() => {
    const missing = unreported(info, (known.model ?? known.presenting)?.extras);
    if (missing.length > 0) {
      const controls = new Intl.ListFormat(getLocale(), { type: 'conjunction' }).format(
        missing.map((id) => deviceLabel({ id }, { labels, printed }))
      );
      return m.buttons_flag_missing({ controls });
    }
    return issuesOf(info, known, 'buttons').length > 0 ? m.buttons_flag_issue() : undefined;
  });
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
  {#if flag}
    <button
      type="button"
      class="flag"
      aria-label={flag}
      title={flag}
      data-buttons-flag
      onclick={() => screen.open('controller', 'buttons')}><Icon name="alert" /></button
    >
  {/if}
  <a
    class="help"
    href={helpHref}
    target="_blank"
    rel="noopener"
    onclick={intoHelp}
    aria-label={m.tile_buttons_help()}
    title={m.tile_buttons_help()}><Icon name="help" /></a
  >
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
    .help {
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      margin-inline-start: auto;
      color: var(--text-muted);
    }

    .help:hover {
      color: var(--accent-text);
    }

    /* The warning sign, before the link to Help at the head's end, in the warning colour. */
    .flag {
      --cut-control: 0px;
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      margin-inline-start: auto;
      padding: 0;
      border: 0;
      background: none;
      color: var(--warn);
    }

    .flag:hover {
      background: none;
      color: var(--text);
    }

    .flag :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    .flag + .help {
      margin-inline-start: 0;
    }

    .help :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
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

    /* A held control's tile: lit as its control is on the drawing, filled in the drawing's lit
       colour with its label in the drawing's dark lit label, and bold, so it is told by more than
       colour. The tile only changes its colours, and the bold is its label's, inside the button,
       so a press lays out nothing but the button. */
    .buttons .tile[data-pressed='true'] {
      border-color: var(--pad-lit);
      background: var(--pad-lit);
      color: var(--pad-lit-label);
    }

    .tile[data-pressed='true'] .name {
      font-weight: 750;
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
      background: color-mix(in oklab, var(--accent) 22%, transparent);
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
      }

      .tile.chattered::after {
        border-block-start-color: CanvasText;
      }
    }
  }
</style>
