<!--
  The stage (docs/plan.md, The stage): headed by the chosen controller's name, with its pad tools at
  the heading's end; its drawing, as large as the stage allows, with a stick circle on each side for
  a pad with sticks, the trigger meters beside the triggers, the connection and battery below the
  pad, and the motion check's note on it; the four tiles under it; and notices over its foot, one at
  a time. All draws every controller at once instead, each under a heading of its own that chooses
  it, and the stage has none. With no controller, it says what to do over an empty pad's outline:
  to connect one, and on the website what padbench is too (Landing.svelte), with the tiles saying
  what they will show, and where WebHID reads, that "+" adds a controller the browser does not
  list. On a phone it is the Overview, which scrolls; with the details open
  there, only the heading and the drawing stay.
-->
<script lang="ts">
  import type { SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { CONTROLLERS_HEADING } from '../headings';
  import LivePad from '../LivePad.svelte';
  import MotionNote from '../MotionNote.svelte';
  import { nameOf } from '../names';
  import { isPad, viewBoxOf } from '../pad/layouts';
  import PadDrawing from '../pad/PadDrawing.svelte';
  import PadStatus from '../PadStatus.svelte';
  import StickCircle from '../StickCircle.svelte';
  import TriggerMeters from '../TriggerMeters.svelte';
  import { circlesBelow } from './circles';
  import Notices from './Notices.svelte';
  import PadName from './PadName.svelte';
  import PadTools from './PadTools.svelte';
  import Landing from './Landing.svelte';
  import { getScreen } from './screen-state.svelte';
  import Tiles from './Tiles.svelte';
  import { inApp } from './window';

  const controllers = getControllers();
  const screen = getScreen();

  const devices = $derived(screen.shownOf(controllers));
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));
  /** The chosen pad's other reading, drawn beside it while Compare is on. */
  const twin = $derived(
    chosen && screen.compare && controllers.details ? controllers.twinOf(chosen) : undefined
  );

  // The sources that read pads, which the keyboard does not until keyboard mode is on.
  const statuses = $derived(
    Object.entries(controllers.sources).filter(([kind]) => kind !== 'keyboard')
  );
  /** Whether no source can read controllers here at all. */
  const unavailable = $derived(
    statuses.length > 0 && statuses.every(([, status]) => status === 'unavailable')
  );
  /** Whether any source is reading, or about to: a source that has not said yet counts. */
  const reading = $derived(
    statuses.length === 0 ||
      statuses.some(([, s]) => s === 'starting' || s === 'live' || s === 'restarting')
  );

  /** Whether the stage is the website's landing: no pad yet, where a source is reading. */
  const landing = $derived(!inApp() && reading && !unavailable);
  /** Whether "+" can add a controller the browser does not list, which the prompt says. */
  const addable = $derived(!inApp() && controllers.sources.webhid === 'live');

  const decoded = (c: Controller) => c.info.buttons.length > 0 || c.info.axes.length > 0;
  const hasStick = (c: Controller, side: 'left' | 'right') =>
    c.info.axes.some((axis) => axis.id === `${side}x`) &&
    c.info.axes.some((axis) => axis.id === `${side}y`);

  /** A drawing's width over its height, so it can be as large as the stage allows. */
  function aspect(c: Controller): number {
    const [, , w, h] = viewBoxOf(screen.drawn(c.info).layout);
    return w / h;
  }

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.compare_gamepad,
    webhid: m.compare_webhid,
    keyboard: m.compare_keyboard,
    engine: m.compare_engine
  };

  /** What a reading can measure, in short, for its heading in the comparison. */
  function measuresOf(reading: Controller): string {
    const { capabilities } = reading.info;
    if (capabilities.reportRate === 'none') return m.compare_measures_polled();
    return reading.rate
      ? m.compare_measures_reports({ hz: String(Math.round(reading.rate.hz)) })
      : m.compare_measures_counting();
  }

  /** The empty pad's width over its height. */
  const GHOST_ASPECT = (() => {
    const [, , w, h] = viewBoxOf('pad');
    return w / h;
  })();

  let stage: HTMLElement | undefined = $state();
  /** Whether the stick circles are in a row below the drawing rather than at its sides, which
   * the stage decides from its own size where the details panel fits beside it (see circles.ts).
   * The phone's layout always has them below. */
  let below = $state(false);

  $effect(() => {
    const aspectNow = chosen && !twin && !screen.all ? aspect(chosen) : undefined;
    const element = stage;
    if (!element || aspectNow === undefined) {
      below = false;
      return;
    }
    const measure = () => {
      const figure = element.querySelector('.stick-circle');
      const tiles = element.querySelector('.tiles');
      if (!figure || !tiles || !matchMedia('(min-width: 45em)').matches) {
        below = false;
        return;
      }
      const style = getComputedStyle(element);
      const px = (value: string) => parseFloat(value) || 0;
      const rem = px(getComputedStyle(document.documentElement).fontSize);
      // A circle's parts are the same size wherever it stands, so both arrangements are measured
      // from them: at the sides, the readouts under the circle, at least 9rem wide; below, the
      // readouts beside it.
      const height = (selector: string) =>
        figure.querySelector(selector)?.getBoundingClientRect().height ?? 0;
      const [caption, ring, readouts] = [height('figcaption'), height('canvas'), height('dl')];
      const gap = px(getComputedStyle(figure).rowGap);
      below = circlesBelow({
        width: element.clientWidth - px(style.paddingInlineStart) - px(style.paddingInlineEnd),
        // The heading takes its row above the drawing either way.
        height:
          element.clientHeight -
          px(style.paddingBlockStart) -
          px(style.paddingBlockEnd) -
          ((element.querySelector('.head')?.getBoundingClientRect().height ?? 0) +
            px(style.rowGap)),
        columnGap: px(style.columnGap),
        rowGap: px(style.rowGap),
        tiles: tiles.getBoundingClientRect().height,
        circle: {
          width: Math.max(9 * rem, ring),
          height: caption + ring + readouts + 2 * gap,
          below: caption + Math.max(ring, readouts) + gap
        },
        aspect: aspectNow,
        widest: 62.5 * rem
      });
    };
    // The stage's size, the tiles' and the circles' cells, which a circle fills once the pad's
    // sticks are known.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const part of element.querySelectorAll('.head, .tiles, .circle')) observer.observe(part);
    return () => observer.disconnect();
  });

  /** Columns for every controller at once: about as many as rows. */
  const columns = $derived(Math.max(1, Math.ceil(Math.sqrt(devices.length))));

  /** A drawing's heading in All: its controller is chosen, and the details panel comes back. */
  function pick(c: Controller): void {
    screen.choose(c.info.id);
    screen.panelOpen = true;
  }
</script>

<main
  class="stage"
  class:all={screen.all}
  class:below
  id="stage"
  bind:this={stage}
  data-section={screen.section}
  aria-labelledby={CONTROLLERS_HEADING}
>
  <!-- Takes focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={CONTROLLERS_HEADING} class="visually-hidden" tabindex="-1">{m.controllers_heading()}</h2>

  {#if screen.all && devices.length > 0}
    <div class="everyone" style:--columns={columns}>
      {#each devices as controller (controller.info.id)}
        {@const drawn = screen.drawn(controller.info)}
        <figure>
          <figcaption>
            <button type="button" onclick={() => pick(controller)}>
              {devices.indexOf(controller) + 1}
              {nameOf(controller, controllers)}
            </button>
          </figcaption>
          {#if decoded(controller)}
            <LivePad {controller} layout={drawn.layout} labels={drawn.labels} />
          {/if}
        </figure>
      {/each}
    </div>
  {:else if chosen}
    {@const drawn = screen.drawn(chosen.info)}
    <!-- The pad's name, which opens its Controller tab, with its tools at the heading's end. -->
    <div class="head">
      <PadName controller={chosen} />
      <PadTools />
    </div>
    {#if twin}
      <div class="comparing" data-comparing>
        {#each [chosen, twin] as reading (reading.info.id)}
          <figure class="reading" data-source={reading.info.source}>
            <figcaption>
              <strong>{SOURCE_NAMES[reading.info.source]()}</strong>
              <span>{measuresOf(reading)}</span>
            </figcaption>
            <LivePad controller={reading} layout={drawn.layout} labels={drawn.labels} />
          </figure>
        {/each}
      </div>
    {:else}
      <div class="drawing">
        {#if decoded(chosen)}
          <div class="frame" style:--aspect={aspect(chosen)}>
            <LivePad controller={chosen} layout={drawn.layout} labels={drawn.labels} />
            {#if isPad(drawn.layout)}
              <TriggerMeters controller={chosen} labels={drawn.labels} />
            {/if}
            <PadStatus controller={chosen} board={!isPad(drawn.layout)} />
            <MotionNote controller={chosen} labels={drawn.labels} board={!isPad(drawn.layout)} />
          </div>
        {:else}
          <p class="message">{m.not_decoded()}</p>
        {/if}
      </div>
    {/if}
    <div class="circle left">
      {#if hasStick(chosen, 'left')}
        <StickCircle controller={chosen} side="left" beside={below} />
      {/if}
    </div>
    <div class="circle right">
      {#if hasStick(chosen, 'right')}
        <StickCircle controller={chosen} side="right" beside={below} />
      {/if}
    </div>
    <div class="tiles">
      <Tiles controller={chosen} />
    </div>
  {:else}
    <div class="empty" class:landing>
      <!-- What to do, over an empty pad, only its outline, where one will be drawn. -->
      <div class="prompt">
        {#if unavailable}
          <p class="message">{m.status_unavailable()}</p>
        {:else if landing}
          <Landing />
        {:else if reading}
          <p class="message">{m.connect_prompt()}</p>
        {/if}
        {#if addable && !unavailable}
          <p class="add-hint" data-add-hint>{m.stage_add_webhid()}</p>
        {/if}
      </div>
      <div class="ghost-box">
        <div class="ghost" aria-hidden="true" data-empty-pad style:--aspect={GHOST_ASPECT}>
          <PadDrawing layout="pad" labels="xbox" />
        </div>
      </div>
    </div>
    <!-- The tiles, waiting, so the screen keeps its shape before and after a pad connects. -->
    <div class="tiles">
      <Tiles about={landing} />
    </div>
  {/if}

  <div class="notices">
    <Notices />
  </div>
</main>

<style>
  @layer components {
    .stage {
      grid-area: stage;
      position: relative;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'head head head'
        'left draw right'
        'tiles tiles tiles';
      gap: 10px 14px;
      min-block-size: 0;
      padding-block: 12px 14px;
      padding-inline: 16px;
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
      container-type: inline-size;
    }

    .stage.all {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'draw';
      grid-template-rows: minmax(0, 1fr);
    }

    /* The drawing's cell is a size container, so the drawing takes the largest box of its shape
       that fits, and never more than 62.5rem across. Where the page scrolls instead, it has no
       height of its own, so only its width counts. */
    .drawing {
      grid-area: draw;
      display: grid;
      place-items: center;
      min-block-size: 0;
      container-type: inline-size;
    }

    /* The drawing with what is drawn on it, the trigger meters, the connection and battery and
       the motion note, is not for selecting (see base.css). */
    .frame {
      position: relative;
      inline-size: min(100cqi, 62.5rem);
      container-type: inline-size;
      user-select: none;
    }

    .circle {
      display: grid;
      align-content: center;
    }

    /* Compare: the two readings side by side, or one above the other where two do not fit. */
    .comparing {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
      align-content: center;
      align-items: start;
      gap: 12px;
      min-block-size: 0;
      overflow: auto;
    }

    .reading {
      display: grid;
      gap: 6px;
      margin: 0;
    }

    /* Two lines kept for each heading, so the drawings line up whether one wraps or not. */
    .reading figcaption {
      min-block-size: calc(2lh + 2px);
      align-content: end;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 10px;
      align-items: baseline;
      font-size: 12px;
      color: var(--text-muted);
    }

    .reading strong {
      color: var(--text);
      font-size: 13px;
    }

    .left {
      grid-area: left;
    }

    .right {
      grid-area: right;
    }

    .tiles {
      grid-area: tiles;
    }

    /* The name at the heading's start, the pad tools at its end, which they keep however narrow
       the stage: they are small, and the name gives way, its line under it wrapping. */
    .head {
      grid-area: head;
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 16px;
      min-inline-size: 0;
    }

    .head > :global(.pad-name) {
      flex: 0 1 auto;
    }

    .head > :global(.pad-tools) {
      flex: none;
    }

    /* The circles keep a stick's left on the left in every language: a right-to-left grid runs
       from the right, so its areas swap. */
    :global([dir='rtl']) .stage:not(.all) {
      grid-template-areas:
        'head head head'
        'right draw left'
        'tiles tiles tiles';
    }

    .everyone {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      align-content: center;
      gap: 12px;
      min-block-size: 0;
      overflow: auto;
    }

    figure {
      display: grid;
      justify-items: center;
      gap: 6px;
      margin: 0;
    }

    figcaption button {
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      padding-block: 4px;
      padding-inline: 10px;
      color: var(--text);
    }

    figcaption button:hover {
      background: var(--accent-soft);
    }

    /* With no controller, an empty pad's outline, where one will be drawn, and what to do under
       it. */
    .empty {
      grid-area: draw;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      justify-items: center;
      gap: 8px;
      /* Where the page scrolls instead, as on a phone, the outline needs a height of its own. */
      min-block-size: 22rem;
    }

    .ghost-box {
      display: grid;
      place-items: start center;
      inline-size: 100%;
      min-block-size: 10rem;
      container-type: size;
    }

    .ghost {
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 40rem);
      opacity: 0.55;
      pointer-events: none;
      --pad-body: transparent;
      --pad-button: transparent;
      --pad-label: color-mix(in oklab, var(--text-muted), transparent 50%);
      --pad-edge: var(--border);
    }

    .ghost :global(:is(.shadow, .print)) {
      display: none;
    }

    .ghost :global(:is(.body, .cap, .outline, .ball, .hub, .rim, .plate)) {
      stroke-dasharray: 6 5;
    }

    .prompt {
      display: grid;
      align-content: start;
      justify-items: center;
      gap: 12px;
      max-inline-size: 36rem;
      padding: 12px;
      text-align: center;
    }

    .message {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    /* That "+" adds a controller the browser does not list, under what to do. */
    .add-hint {
      margin: 0.5rem 0 0;
      font-size: 13px;
      color: var(--text-muted);
      text-wrap: balance;
    }

    /* The website's landing is wider, so its heading keeps to two lines. */
    .landing .prompt {
      max-inline-size: 50rem;
    }

    /* Notices sit over the foot of the drawing, so nothing moves when one appears. */
    .notices {
      grid-area: draw;
      align-self: end;
      z-index: 3;
      display: grid;
      justify-items: center;
      pointer-events: none;
    }

    .notices > :global(*) {
      pointer-events: auto;
    }

    /* With room above and below the drawing, the circles in a row under it, each centred under
       its half, as a phone has them. */
    .stage.below:not(.all) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto auto;
      grid-template-areas:
        'head head'
        'draw draw'
        'left right'
        'tiles tiles';
    }

    .stage.below .circle {
      justify-items: center;
      min-inline-size: 0;
    }

    /* The drawing stands on the circles, whatever room is left above it. */
    .stage.below .drawing {
      place-items: end center;
    }

    :global([dir='rtl']) .stage.below:not(.all) {
      grid-template-areas:
        'head head'
        'draw draw'
        'right left'
        'tiles tiles';
    }

    @media (min-height: 28em) and (min-width: 45em) {
      .stage {
        container-type: size;
      }

      .drawing {
        container-type: size;
      }

      .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)), 62.5rem);
      }
    }

    /* On a phone, the Overview: the drawing, the circles side by side, and the tiles, scrolling;
       with the details open, the drawing alone, made smaller above them. */
    @media (max-width: 44.99em) {
      .stage {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head head'
          'draw draw'
          'left right'
          'tiles tiles';
        align-content: start;
        gap: 8px;
        padding-block: 8px;
        padding-inline: 10px;
        background-size: 14px 14px;
        overflow: auto;
        overscroll-behavior: contain;
      }

      .drawing {
        block-size: min(40dvh, calc((100vw - 20px) * 0.7));
        container-type: size;
      }

      /* Where the landing is taller than the screen, the outline under it keeps its own height,
         and the page scrolls to the tiles. */
      .empty.landing {
        grid-template-rows: auto 11rem;
        min-block-size: auto;
      }

      .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)));
      }

      .circle {
        justify-items: center;
      }

      :global([dir='rtl']) .stage:not(.all) {
        grid-template-areas:
          'head head'
          'draw draw'
          'right left'
          'tiles tiles';
      }

      .stage[data-section='details'] {
        grid-template-areas:
          'head head'
          'draw draw';
        overflow: hidden;
      }

      .stage[data-section='details'] :is(.circle, .tiles) {
        display: none;
      }
    }
  }
</style>
