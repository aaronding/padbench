<!--
  The Polling rate card, among the cards beside the drawing and under it (docs/plan.md, The cards),
  where the source counts a rate, through WebHID and the app's engine: in Hz, the latest, and under
  it the highest since the pad connected, never shown below the latest, and where it counts
  anything but every report, which is the pad's polling rate as it stands, a word on what: for an
  XInput pad, whose state changes are all it counts, the hint to rotate a stick, which changes in
  every report as it moves, so the rate then reaches the pad's; or that a browser's polling caps it.
  Where every report's time is known, from the latest intervals between reports the median, the
  jitter (p99−median) and the longest gap, to two decimals and set right, so their points line up,
  beside a histogram of them, named for screen readers by
  how many it counts and their median. Those need every report's time: WebHID passes each one on,
  and the engine's full stream does, so while the card shows it asks the engine for the full stream
  of a pad whose reports it counts, and gives the thinned one back after. An XInput pad's state
  changes are not reports, so it has its rate alone. Tinted with the accent, since it shows what
  most testers cannot; a link opens Help's Polling rate article, which says what the figures are and
  why there is no latency figure, so the card carries no notes but a known issue's, under its title
  where one holds for the pad here (known-issues.ts), with a link to it in Help.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { RATE_HELP } from '$lib/help/entries';
  import type { IntervalSummary } from '$lib/model/intervals';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Icon from './Icon.svelte';
  import IssueNote from './IssueNote.svelte';
  import { intoHelp } from './screen/window';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();
  const engine = getEngine();
  const helpHref = resolve(localizeHref(RATE_HELP) as Pathname);
  const id = $props.id();

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const ms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });
  const hundredths = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  /** The latest intervals' summary, read twice a second. */
  let spread: IntervalSummary | undefined = $state.raw();
  onMount(() => {
    spread = controller.intervals.summary();
    const reader = setInterval(() => (spread = controller.intervals.summary()), 500);
    return () => clearInterval(reader);
  });

  // An engine pad sends every report's row only in its full stream, which the card asks for while
  // it shows, and gives back after, unless the pad was already on it. Only the pad shown reruns
  // this: the engine answers with a new device line, which must not give it back.
  const deviceId = $derived(controller.info.id);
  $effect(() => {
    const id = deviceId;
    const asked = untrack(() => {
      const { source, stream, capabilities, recording } = controller.info;
      if (
        source !== 'engine' ||
        recording !== undefined ||
        stream !== 'thinned' ||
        capabilities.reportRate !== 'reports'
      ) {
        return false;
      }
      engine.stream(id, 'full');
      return true;
    });
    return () => {
      if (asked && controllers.devices.some((c) => c.info.id === id)) engine.stream(id, 'thinned');
    };
  });

  /** Microseconds as milliseconds, to a tenth or a hundredth as the size asks. */
  const msOf = (us: number) => m.timing_ms({ ms: ms.format(us / 1000) });
  /** The figures' microseconds as milliseconds, always to a hundredth, so their points line up. */
  const figure = (us: number) => m.timing_ms({ ms: hundredths.format(us / 1000) });
  const tallest = $derived(spread ? Math.max(1, ...spread.bins) : 1);

  const kind = $derived(controller.info.capabilities.reportRate);
  const rate = $derived(controller.rate);
  /** Whether every report's time is known, so the intervals between them are: not while an engine
   * pad's stream is thinned, before the engine answers the card or once the Raw tab's box thins
   * it again. */
  const timed = $derived(
    (kind === 'reports' || kind === 'capped') && controller.info.stream !== 'thinned'
  );
</script>

<section class="rate-card cut featured" aria-labelledby="{id}-title" data-tile="rate">
  <div class="head">
    <h3 id="{id}-title">{m.tile_rate()}</h3>
    <a
      class="help"
      href={helpHref}
      target="_blank"
      rel="noopener"
      onclick={intoHelp}
      aria-label={m.tile_rate_help()}
      title={m.tile_rate_help()}><Icon name="help" /></a
    >
  </div>
  <IssueNote {controller} affects="rate" />
  <div class="body">
    <div class="now">
      <div class="reading">
        {#if !rate}
          <div class="big">…</div>
          <div class="sub">{m.tile_rate_counting()}</div>
        {:else}
          <!-- Now, and under it the highest it kept since it connected, never below now, and
               what is counted where it is not every report. -->
          <div class="line">
            <span class="big num" data-timing-rate>
              {m.tile_rate_hz({ hz: whole.format(rate.hz) })}
            </span>
            <span class="aside num"
              >{m.tile_rate_highest({
                hz: whole.format(Math.max(controller.rateHighest ?? 0, rate.hz))
              })}</span
            >
            {#if rate.kind === 'state_changes'}
              <span class="aside">{m.tile_rate_rotate()}</span>
            {:else if rate.kind === 'capped'}
              <span class="aside">{m.tile_rate_capped()}</span>
            {/if}
          </div>
        {/if}
      </div>
      {#if timed && spread}
        <dl class="figures num" data-timing-spread>
          <dt>{m.timing_median()}</dt>
          <dd>{figure(spread.median)}</dd>
          <dt>{m.timing_jitter()}</dt>
          <dd data-jitter>{figure(spread.jitter)}</dd>
          <dt>{m.timing_longest()}</dt>
          <dd data-longest>{figure(spread.longest)}</dd>
        </dl>
      {/if}
    </div>
    {#if timed}
      {#if spread}
        <div class="chart">
          <figure class="histogram">
            <svg
              viewBox="0 0 {spread.bins.length} 40"
              preserveAspectRatio="none"
              role="img"
              aria-label={m.timing_histogram_label({
                count: whole.format(spread.count),
                median: msOf(spread.median)
              })}
            >
              {#each spread.bins as count, i (i)}
                {#if count > 0}
                  <rect
                    x={i + 0.1}
                    y={40 - Math.max(1, (count / tallest) * 40)}
                    width="0.8"
                    height={Math.max(1, (count / tallest) * 40)}
                  />
                {/if}
              {/each}
            </svg>
            <figcaption>
              <span class="num">{msOf(0)}</span>
              <span>{m.timing_histogram({ count: whole.format(spread.count) })}</span>
              <span class="num">{msOf(spread.binUs * spread.bins.length)}</span>
            </figcaption>
          </figure>
          {#if spread.beyond > 0}
            <p class="note">{m.timing_beyond({ count: whole.format(spread.beyond) })}</p>
          {/if}
        </div>
      {:else}
        <p class="note">{m.timing_spread_waiting()}</p>
      {/if}
    {/if}
  </div>
</section>

<style>
  @layer components {
    /* Cut corners, drawn behind the card (see components.css). */
    .rate-card {
      container-type: inline-size;
      --c: 12px;
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 6px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    /* What WebHID and the app add, which most testers cannot show: in the violet that marks
       them, its corner notched in it. */
    .featured {
      --cut-fill: color-mix(in oklab, var(--surface), var(--extra-soft) 70%);
      --cut-line: color-mix(in oklab, var(--extra), var(--border-subtle) 55%);
      --cut-notch: var(--extra);
    }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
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

    .help {
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      color: var(--text-muted);
    }

    .help:hover {
      color: var(--accent-text);
    }

    .help :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* The rate and its figures, then the histogram under them, or beside them where the card is
       wide enough. */
    .body {
      display: grid;
      gap: 10px 20px;
      min-inline-size: 0;
    }

    .now,
    .reading {
      display: grid;
      align-content: start;
      gap: 3px;
      min-inline-size: 0;
    }

    @container (width >= 34rem) {
      .body {
        grid-template-columns: minmax(0, 15rem) minmax(0, 1fr);
        align-items: start;
      }
    }

    .big {
      font-size: 18px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--accent-text);
    }

    /* The rate, and under it the highest and what is counted, whatever the card's width. */
    .line {
      display: grid;
      justify-items: start;
      gap: 2px;
    }

    .aside {
      font-size: 12px;
      color: var(--text-muted);
    }

    .sub {
      display: flex;
      flex-wrap: wrap;
      gap: 0 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .figures {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 3px 12px;
      margin: 6px 0 0;
      font-size: 12px;
    }

    .figures dt {
      color: var(--text-muted);
    }

    /* Set right, each to a hundredth, so their points line up. */
    .figures dd {
      margin: 0;
      text-align: end;
    }

    /* Where the card is narrow, the figures beside the rate rather than under it, from its top, so
       the card is no taller than it needs to be. */
    @container (width >= 22rem) and (width < 34rem) {
      .now {
        grid-template-columns: minmax(0, 1fr) max-content;
        align-items: start;
        column-gap: 20px;
      }

      .figures {
        margin: 0;
      }
    }

    .chart {
      display: grid;
      gap: 4px;
      min-inline-size: 0;
    }

    .histogram {
      display: grid;
      gap: 4px;
      min-inline-size: 0;
      margin: 0;
    }

    /* Left to right in every language, as a time axis. */
    .histogram svg {
      display: block;
      inline-size: 100%;
      block-size: 72px;
      border-block-end: 1px solid var(--border);
      direction: ltr;
    }

    .histogram rect {
      fill: var(--accent);
    }

    .histogram figcaption {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      color: var(--text-muted);
      direction: ltr;
    }

    .note {
      margin: 0;
      font-size: 11px;
      color: var(--text-muted);
    }

    @media (forced-colors: active) {
      .histogram rect {
        fill: CanvasText;
      }
    }
  }
</style>
