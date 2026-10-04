<!--
  A controller's axes as the device reports them: each stick as a dot in a square beside its x and
  y, each trigger as a bar beside its value, with the points where it counts as pressed and
  released, but one that only clicks, which is a button here too, and any other axis as a value; and under each, the lowest and highest it reached,
  which ticks also mark on the stick's square, x along its lower edge and y along its right, and
  on the trigger's bar. Each value reads as a percentage, which is the same for a pad whichever
  source reads it, with the source's raw value after it, which is not: the app's engine gives
  XInput's integers and the browser the Gamepad API's fractions, each with its own sign for up. A
  stick within its drift and three times its typical wander of centre reads as at rest instead.
  Where a stick's or a trigger's axis sits in the pad's report shows beside it only with the
  debugging details; an axis with no other name is known by it, so always shows it.
  Values change up to every frame, so they never pass through Svelte: the markup is built from the
  device's description alone, and a frame loop writes into it, moving the dots and fills every
  frame and changing the numbers at most ten times a second, so they read rather than flicker.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { TRIGGER_PRESS, TRIGGER_RELEASE, normalizeAxis } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import {
    NumberPace,
    axisGroups,
    percentFormat,
    positionStep,
    positionText,
    readoutFraction,
    type StickSide
  } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { controlLabel, deviceLabel } from '$lib/model/labels';
  import { isTrigger, triggerClicks } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, name, labels }: { controller: Controller; name: string; labels: LabelSet } =
    $props();

  const screen = getScreen();
  const controllers = getControllers();
  /** The family whose words the pad prints, for the triggers' names. */
  const printed = $derived(screen.recognise(controller.info).printed);

  const groups = $derived(axisGroups(controller.info.axes));
  /** The triggers that do not only click: one that clicks is a button here too, and is left out. */
  const pulled = $derived.by(() => {
    const context = {
      layout: screen.drawn(controller.info).layout,
      family: screen.recognise(controller.info).family
    };
    return groups.triggers.filter((index) => !triggerClicks(controller.info, index, context));
  });
  /** The axes that are a stick's y, whose percentage counts up as positive. */
  const stickYs = $derived(new Set(groups.sticks.map((stick) => stick.y)));

  const stickCaption: Record<StickSide, () => string> = {
    left: m.stick_left,
    right: m.stick_right
  };

  // The readout is laid out left to right, as the controller is, but its words read in the page's
  // own direction.
  const textDir = getTextDirection(getLocale());

  // Raw values as the device gives them: integers from the engine, and floats from the Gamepad API,
  // whose digits past the fourth are noise. No grouping, so 32767 keeps its width and reads as one
  // number; and no sign on a value that rounds to zero, so a stick at rest does not flicker
  // between 0 and -0.
  const rawFormat = new Intl.NumberFormat(getLocale(), {
    useGrouping: false,
    maximumFractionDigits: 4,
    signDisplay: 'negative'
  });
  // Every percentage on the readout, the thresholds included, written one way.
  const percent = percentFormat(getLocale());

  // What the frame loop writes to, by axis index, bound by the markup: each axis's value, and the
  // element whose --at is its position. A stick's two axes move nested elements, the outer across
  // and the inner, the dot, down; a trigger's fills its bar.
  const values: (HTMLElement | null)[] = [];
  const movers: (HTMLElement | null)[] = [];
  /** Where each axis's lowest and highest so far are written, a few times a second, and the ticks
   * that mark them on its square or bar. */
  const ranges: (HTMLElement | null)[] = [];
  const lows: (HTMLElement | null)[] = [];
  const highs: (HTMLElement | null)[] = [];
  /** Each axis's value as last drawn, so an axis at rest costs a comparison a frame, and each
   * value's text as last written. */
  const drawn: number[] = [];
  const written: string[] = [];
  /** Whether each axis is a stick's that reads as at rest, by index, worked out afresh each time
   * the numbers change. */
  const resting: boolean[] = [];
  const pace = new NumberPace();
  /** Set when the markup is rebuilt, so the next frame writes every value into it. */
  let stale = true;

  $effect(() => {
    void groups;
    stale = true;
  });

  /** Moves the dots and fills of the axes that moved since the last frame, and changes the numbers
   * when they are due. Between those, nothing is allocated: a position's text is made once, up
   * front. */
  function draw(now: number): void {
    const { axes } = controller;
    const info = controller.info.axes;
    const all = stale;
    stale = false;
    const count = Math.min(axes.length, info.length);
    for (let i = 0; i < count; i++) {
      const value = axes[i];
      if (!all && Object.is(value, drawn[i])) continue;
      drawn[i] = value;
      const mover = movers[i];
      if (mover) {
        const step = positionStep(normalizeAxis(info[i], value), isTrigger(info[i]) ? 0 : -1);
        mover.style.setProperty('--at', positionText(step));
      }
    }
    if (!pace.due(now) && !all) return;
    writeValues(count, all);
    drawRanges(count);
  }

  /** Writes each axis's value, or "At rest" for the axes of a stick that reads as at rest. */
  function writeValues(count: number, all: boolean): void {
    const { axes, stats } = controller;
    const info = controller.info.axes;
    const now = performance.now() * 1000;
    resting.fill(false);
    for (const { side, x, y } of groups.sticks) {
      if (x >= count || y >= count) continue;
      const trace = side === 'left' ? stats.left : stats.right;
      const still = trace.atRest(
        normalizeAxis(info[x], axes[x]),
        normalizeAxis(info[y], axes[y]),
        now
      );
      resting[x] = still;
      resting[y] = still;
    }
    for (let i = 0; i < count; i++) {
      const element = values[i];
      if (!element) continue;
      const text = resting[i]
        ? m.stick_at_rest()
        : m.axis_value({
            percent: percent.format(readoutFraction(info[i], axes[i], stickYs.has(i))),
            raw: rawFormat.format(axes[i])
          });
      if (!all && text === written[i]) continue;
      written[i] = text;
      // Rewriting the text node, rather than textContent, keeps the element's one child.
      if (element.firstChild) element.firstChild.nodeValue = text;
      else element.textContent = text;
    }
  }

  /** Writes each axis's lowest and highest so far, as its percentage reads, up as positive, and
   * moves its ticks to them, where the dot or the fill would be. */
  function drawRanges(count: number): void {
    const { low, high } = controller.stats;
    const info = controller.info.axes;
    for (let i = 0; i < count; i++) {
      if (low[i] === undefined) continue;
      const element = ranges[i];
      if (element) {
        const sign = stickYs.has(i) ? -1 : 1;
        const [a, b] = [low[i] * sign, high[i] * sign].sort((p, q) => p - q);
        const text = m.axis_range({ low: percent.format(a), high: percent.format(b) });
        if (element.textContent !== text) element.textContent = text;
      }
      const lowest = isTrigger(info[i]) ? 0 : -1;
      mark(lows[i], positionStep(low[i], lowest));
      mark(highs[i], positionStep(high[i], lowest));
    }
  }

  /** Shows a tick at a step of its axis's travel. */
  function mark(tick: HTMLElement | null, step: number): void {
    if (!tick) return;
    tick.style.setProperty('--at', positionText(step));
    tick.hidden = false;
  }

  onMount(() => {
    let frame = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      draw(now);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- No live region: values change up to ten times a second, and a screen reader reads them when
     it reaches them. Each stick and trigger is named by its caption. -->
<div class="readout">
  <!-- A controller's left stick and trigger are on the left in every language. -->
  <div class="axes" dir="ltr" role="group" aria-label={m.controller_axes({ name })}>
    {#each groups.sticks as stick (stick.side)}
      {@const x = controller.info.axes[stick.x]}
      {@const y = controller.info.axes[stick.y]}
      <figure class="stick" data-stick={stick.side}>
        <figcaption dir={textDir}>{stickCaption[stick.side]()}</figcaption>
        <div class="gate" aria-hidden="true">
          <div class="full"></div>
          <i class="tick x" data-low bind:this={lows[stick.x]} hidden></i>
          <i class="tick x" data-high bind:this={highs[stick.x]} hidden></i>
          <i class="tick y" data-low bind:this={lows[stick.y]} hidden></i>
          <i class="tick y" data-high bind:this={highs[stick.y]} hidden></i>
          <div class="across" bind:this={movers[stick.x]}>
            <div class="dot" bind:this={movers[stick.y]}></div>
          </div>
        </div>
        <dl class="values">
          <div data-axis={x.id}>
            <dt>
              {m.stick_x()}{#if controllers.details}
                <span class="raw">{x.raw}</span>{/if}
            </dt>
            <dd class="value" bind:this={values[stick.x]}></dd>
            <dd class="range" bind:this={ranges[stick.x]}></dd>
          </div>
          <div data-axis={y.id}>
            <dt>
              {m.stick_y()}{#if controllers.details}
                <span class="raw">{y.raw}</span>{/if}
            </dt>
            <dd class="value" bind:this={values[stick.y]}></dd>
            <dd class="range" bind:this={ranges[stick.y]}></dd>
          </div>
        </dl>
      </figure>
    {/each}

    {#if pulled.length > 0}
      <div class="triggers">
        {#each pulled as index (index)}
          {@const trigger = controller.info.axes[index]}
          <figure class="trigger" data-axis={trigger.id}>
            <figcaption>
              <span class="label">{deviceLabel(trigger, { labels, printed })}</span>
              {#if controllers.details}<span class="raw">{trigger.raw}</span>{/if}
            </figcaption>
            <div
              class="bar"
              aria-hidden="true"
              style:--press={TRIGGER_PRESS}
              style:--release={TRIGGER_RELEASE}
            >
              <div class="fill" bind:this={movers[index]}></div>
              <div class="mark press"></div>
              <div class="mark release"></div>
              <i class="tick" data-low bind:this={lows[index]} hidden></i>
              <i class="tick" data-high bind:this={highs[index]} hidden></i>
            </div>
            <span class="value" bind:this={values[index]}></span>
            <span class="range" bind:this={ranges[index]}></span>
          </figure>
        {/each}
      </div>
    {/if}

    {#if groups.others.length > 0}
      <figure class="others">
        <figcaption dir={textDir}>{m.axes_other()}</figcaption>
        <dl class="values">
          {#each groups.others as index (index)}
            {@const axis = controller.info.axes[index]}
            {@const label = controlLabel(axis)}
            <div data-axis={axis.id}>
              <!-- A numbered axis by its number, with where it sits where that says more. -->
              <dt class="raw">{label === axis.raw ? label : `${label} ${axis.raw}`}</dt>
              <dd class="value" bind:this={values[index]}></dd>
              <dd class="range" bind:this={ranges[index]}></dd>
            </div>
          {/each}
        </dl>
      </figure>
    {/if}
  </div>

  {#if pulled.length > 0}
    <p class="thresholds">
      {m.trigger_thresholds({
        press: percent.format(TRIGGER_PRESS),
        release: percent.format(TRIGGER_RELEASE)
      })}
    </p>
  {/if}
</div>

<style>
  @layer components {
    .readout {
      margin-block-start: 1rem;
    }

    .range {
      font-size: 0.8em;
      color: var(--text-muted);
    }

    .values .range {
      grid-column: 1 / -1;
      margin-block-start: -0.2rem;
    }

    .range:empty {
      display: none;
    }

    .axes {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 1rem 2rem;
    }

    figure {
      margin: 0;
    }

    figcaption {
      margin-block-end: 0.4rem;
      font-weight: 600;
    }

    .raw {
      font-family: ui-monospace, monospace;
      font-size: 0.75em;
      font-weight: normal;
      opacity: 0.75;
    }

    /* Tabular digits and a fixed width, as wide as a percentage and a raw value usually are
       together, so a moving value does not shake what is beside it. */
    .value {
      margin: 0;
      min-inline-size: 16ch;
      font-family: ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    .values {
      display: grid;
      grid-template-columns: auto auto;
      align-items: baseline;
      gap: 0.2rem 0.75rem;
      margin-block: 0.5rem 0;
    }

    .values > div {
      display: contents;
    }

    /* The square a stick moves in, with its centre marked. The dot reaches its edges at full
       travel on each axis, and the circle at full travel in any direction: a pad whose stick
       reaches past it in the diagonals, as a DualSense's does, reports a squarer range than a
       circle. */
    .gate {
      --gate: 6rem;
      --dot: 0.8rem;
      --reach: calc((var(--gate) - var(--dot)) / 2);
      position: relative;
      /* The reach is measured inside the border, so the border sits outside the square. */
      box-sizing: content-box;
      inline-size: var(--gate);
      block-size: var(--gate);
      border: 2px solid currentColor;
      border-radius: 0.4rem;
    }

    .full {
      position: absolute;
      inset: calc(var(--dot) / 2);
      border: 1px dashed currentColor;
      border-radius: 50%;
      opacity: 0.5;
    }

    .gate::before,
    .gate::after {
      content: '';
      position: absolute;
      opacity: 0.4;
    }

    .gate::before {
      inset-block: 0;
      inset-inline-start: calc(50% - 0.5px);
      border-inline-start: 1px solid currentColor;
    }

    .gate::after {
      inset-inline: 0;
      inset-block-start: calc(50% - 0.5px);
      border-block-start: 1px solid currentColor;
    }

    /* translate is physical, which is what a stick is: the readout is always left to right. The
       box that moves across is a point at the centre, not the whole square: a moved box still
       counts toward the page's scroll size, and a point never leaves the square, where a square's
       worth of box would stick out of it and scroll the page sideways. */
    .across {
      --at: 0;
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      translate: calc(var(--at) * var(--reach)) 0;
    }

    .dot {
      --at: 0;
      position: absolute;
      inset-block-start: calc(var(--dot) / -2);
      inset-inline-start: calc(var(--dot) / -2);
      inline-size: var(--dot);
      block-size: var(--dot);
      border-radius: 50%;
      background: CanvasText;
      translate: 0 calc(var(--at) * var(--reach));
    }

    /* The lowest and highest the stick reached on each axis, as ticks on the square's edges where
       the dot's centre went: x along the lower edge, y along the right. Borders, which forced
       colours keep. */
    .gate .tick {
      --at: 0;
      position: absolute;
    }

    .tick.x {
      inset-block-end: 0;
      inset-inline-start: calc(50% - 1px);
      block-size: calc(var(--dot) / 2);
      border-inline-start: 2px solid currentColor;
      translate: calc(var(--at) * var(--reach)) 0;
    }

    .tick.y {
      inset-inline-end: 0;
      inset-block-start: calc(50% - 1px);
      inline-size: calc(var(--dot) / 2);
      border-block-start: 2px solid currentColor;
      translate: 0 calc(var(--at) * var(--reach));
    }

    .triggers {
      display: grid;
      gap: 1rem;
    }

    .trigger {
      display: grid;
      grid-template-columns: auto auto;
      align-items: center;
      column-gap: 0.75rem;
    }

    .trigger figcaption {
      grid-column: 1 / -1;
    }

    /* A trigger's travel, with the press and release points marked beneath it, where the fill
       cannot hide them. */
    .bar {
      position: relative;
      inline-size: 8rem;
      block-size: 1rem;
      margin-block: 0.4rem 0.5rem;
      border: 2px solid currentColor;
      border-radius: 0.3rem;
    }

    .fill {
      --at: 0;
      block-size: 100%;
      inline-size: calc(var(--at) * 100%);
      background: CanvasText;
    }

    .mark {
      position: absolute;
      inset-block-start: calc(100% + 2px);
      block-size: 0.5rem;
      border-inline-start: 2px solid currentColor;
      translate: -1px 0;
    }

    .press {
      inset-inline-start: calc(var(--press) * 100%);
    }

    .release {
      inset-inline-start: calc(var(--release) * 100%);
      border-inline-start-style: dotted;
    }

    /* The lowest and highest the trigger reached, above the bar, where the fill cannot hide them
       and the press and release points beneath do not meet them. */
    .bar .tick {
      --at: 0;
      position: absolute;
      inset-block-end: calc(100% + 2px);
      inset-inline-start: calc(var(--at) * 100%);
      block-size: 0.4rem;
      border-inline-start: 2px solid currentColor;
      translate: -1px 0;
    }

    .thresholds {
      margin-block: 0.5rem 0;
      font-size: 0.85em;
    }

    @media (forced-colors: active) {
      .dot,
      .fill {
        forced-color-adjust: none;
        background: CanvasText;
      }
    }
  }
</style>
