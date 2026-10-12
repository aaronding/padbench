<!--
  Each of a controller's axes as padbench reads it, in the Raw tab (docs/plan.md, Details panel):
  its value now, as a percentage of its travel, which is the same for a pad whichever source reads
  it, with the source's raw value after it, which is not: the app's engine gives XInput's integers
  and the browser the Gamepad API's fractions, each with its own sign for up; and under it the
  lowest and highest it reached, which Reset, in the Sticks card, forgets. Each stick's axes are
  under its name, its y counting up as positive, and read "At rest" within its drift and three times
  its typical wander of centre; then each trigger that does not only click, one that clicks being a
  button here too; then any other axis, by its name, or where it sits in the pad's reports where
  nothing else names it, a numbered axis only once it has moved, its lowest and highest apart or
  its value changed since the readout first showed it, as a browser lists slots a pad never moves:
  those that have not are named on one line, "Not moved yet", until they do. Values change up to
  every frame, so they never pass through Svelte: the
  markup is built from the device's description alone, and a frame loop writes into it at most ten
  times a second, so they read rather than flicker. Nothing shows for a pad with no axis to read, as
  the keyboard, whose only axes are triggers that click.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { NUMBERED_AXIS, normalizeAxis } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import {
    NumberPace,
    axisGroups,
    percentFormat,
    readoutFraction,
    type StickSide
  } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { controlLabel, deviceLabel } from '$lib/model/labels';
  import { triggerClicks } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, name, labels }: { controller: Controller; name: string; labels: LabelSet } =
    $props();

  const screen = getScreen();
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
  /** The numbered axes seen to move, by id, each once the frame loop finds it has, and the device
   * they are of. */
  let seen: { device: string; moved: readonly string[] } = $state.raw({ device: '', moved: [] });
  const moved = $derived(seen.device === controller.info.id ? seen.moved : []);
  /** The other axes that have not moved, all numbered, which wait out of the readout. */
  const still = $derived(
    groups.others.filter((index) => {
      const { id } = controller.info.axes[index];
      return NUMBERED_AXIS.test(id) && !moved.includes(id);
    })
  );
  /** The other axes shown. */
  const others = $derived(groups.others.filter((index) => !still.includes(index)));
  /** The axes that are a stick's y, whose percentage counts up as positive. */
  const stickYs = $derived(new Set(groups.sticks.map((stick) => stick.y)));
  /** Whether there is an axis to show, or to say has not moved. */
  const any = $derived(groups.sticks.length > 0 || pulled.length > 0 || groups.others.length > 0);
  const list = new Intl.ListFormat(getLocale(), { type: 'unit', style: 'short' });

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
  // Every percentage on the readout written one way.
  const percent = percentFormat(getLocale());

  // What the frame loop writes to, by axis index, bound by the markup: each axis's value, and
  // where its lowest and highest so far are written.
  const values: (HTMLElement | null)[] = [];
  const ranges: (HTMLElement | null)[] = [];
  /** Each value's text as last written. */
  const written: string[] = [];
  /** Whether each axis is a stick's that reads as at rest, by index, worked out afresh each time
   * the numbers change. */
  const resting: boolean[] = [];
  const pace = new NumberPace();
  /** Set when the markup is rebuilt, so the next frame writes every value into it. */
  let stale = true;
  /** Each axis not moved yet, by index: its value as the readout first found it. */
  const first: (number | undefined)[] = [];

  $effect(() => {
    void controller.info;
    first.length = 0;
  });

  $effect(() => {
    void groups;
    void others;
    stale = true;
  });

  /** Writes each axis's value, or "At rest" for the axes of a stick that reads as at rest, and its
   * lowest and highest so far, when the numbers are due. */
  function draw(time: number): void {
    const all = stale;
    if (!pace.due(time) && !all) return;
    stale = false;
    const { axes, stats } = controller;
    const info = controller.info.axes;
    const count = Math.min(axes.length, info.length);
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
    for (const index of still) {
      const value = axes[index];
      first[index] ??= value;
      const low = stats.low[index];
      if ((low === undefined || low === stats.high[index]) && value === first[index]) continue;
      seen = { device: controller.info.id, moved: [...moved, info[index].id] };
    }
    for (let i = 0; i < count; i++) {
      const element = values[i];
      if (element) {
        const text = resting[i]
          ? m.stick_at_rest()
          : m.axis_value({
              percent: percent.format(readoutFraction(info[i], axes[i], stickYs.has(i))),
              raw: rawFormat.format(axes[i])
            });
        if (all || text !== written[i]) {
          written[i] = text;
          // Rewriting the text node, rather than textContent, keeps the element's one child.
          if (element.firstChild) element.firstChild.nodeValue = text;
          else element.textContent = text;
        }
      }
      const range = ranges[i];
      if (range && stats.low[i] !== undefined) {
        // As its percentage reads, up as positive.
        const sign = stickYs.has(i) ? -1 : 1;
        const [a, b] = [stats.low[i] * sign, stats.high[i] * sign].sort((p, q) => p - q);
        const text = m.axis_range({ low: percent.format(a), high: percent.format(b) });
        if (range.textContent !== text) range.textContent = text;
      } else if (range?.textContent) {
        range.textContent = '';
      }
    }
  }

  onMount(() => {
    let frame = 0;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      draw(time);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- No live region: values change up to ten times a second, and a screen reader reads them when
     it reaches them. Each stick and group is named by its caption. -->
{#if any}
  <section class="readout">
    <h3>{m.raw_each_axis()}</h3>
    <!-- A controller's left stick and trigger are on the left in every language. -->
    <div class="axes" dir="ltr" role="group" aria-label={m.controller_axes({ name })}>
      {#each groups.sticks as stick (stick.side)}
        {@const x = controller.info.axes[stick.x]}
        {@const y = controller.info.axes[stick.y]}
        <figure data-stick={stick.side}>
          <figcaption dir={textDir}>{stickCaption[stick.side]()}</figcaption>
          <dl class="values">
            <div data-axis={x.id}>
              <dt>{m.stick_x()}</dt>
              <dd class="value"><span class="live-figure" bind:this={values[stick.x]}></span></dd>
              <dd class="range" bind:this={ranges[stick.x]}></dd>
            </div>
            <div data-axis={y.id}>
              <dt>{m.stick_y()}</dt>
              <dd class="value"><span class="live-figure" bind:this={values[stick.y]}></span></dd>
              <dd class="range" bind:this={ranges[stick.y]}></dd>
            </div>
          </dl>
        </figure>
      {/each}

      {#if pulled.length > 0}
        <figure data-triggers>
          <figcaption dir={textDir}>{m.axes_triggers()}</figcaption>
          <dl class="values">
            {#each pulled as index (index)}
              {@const trigger = controller.info.axes[index]}
              <div data-axis={trigger.id}>
                <dt><span class="label">{deviceLabel(trigger, { labels, printed })}</span></dt>
                <dd class="value"><span class="live-figure" bind:this={values[index]}></span></dd>
                <dd class="range" bind:this={ranges[index]}></dd>
              </div>
            {/each}
          </dl>
        </figure>
      {/if}

      {#if groups.others.length > 0}
        <figure class="others">
          <figcaption dir={textDir}>{m.axes_other()}</figcaption>
          <dl class="values">
            {#each others as index (index)}
              {@const axis = controller.info.axes[index]}
              {@const label = controlLabel(axis)}
              <div data-axis={axis.id}>
                <!-- A numbered axis by where it sits, which is all that names it. -->
                <dt class:raw={label === axis.raw}>{label}</dt>
                <dd class="value"><span class="live-figure" bind:this={values[index]}></span></dd>
                <dd class="range" bind:this={ranges[index]}></dd>
              </div>
            {/each}
          </dl>
          {#if still.length > 0}
            <p class="still" data-still-axes>
              {m.axes_not_moved({
                axes: list.format(still.map((index) => controller.info.axes[index].raw))
              })}
            </p>
          {/if}
        </figure>
      {/if}
    </div>
  </section>
{/if}

<style>
  @layer components {
    .readout {
      display: grid;
      gap: 8px;
      font-size: 13px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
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
      font-weight: 600;
    }

    .range {
      font-size: 0.8em;
      color: var(--text-muted);
    }

    /* The axes not moved yet, as quiet as the ranges. */
    .still {
      margin: 0.3rem 0 0;
      max-inline-size: 22em;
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

    .raw {
      font-family: var(--font-mono);
      font-size: 0.85em;
      font-weight: normal;
    }

    /* Tabular digits and a fixed width, as wide as a percentage and a raw value are together, so
       a moving value does not shake what is beside it, and is laid out alone. */
    .value {
      --figure-width: 16ch;
      margin: 0;
      min-inline-size: 16ch;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    .values {
      display: grid;
      grid-template-columns: auto auto;
      align-items: baseline;
      gap: 0.2rem 0.75rem;
      margin-block: 0.4rem 0;
    }

    .values > div {
      display: contents;
    }
  }
</style>
