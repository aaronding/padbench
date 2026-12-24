<!--
  The Polling rate card, among the cards beside the drawing and under it (docs/plan.md, The
  cards), where the source counts a rate, through WebHID and the app's engine: in Hz, the latest,
  and at its end the highest since the pad connected, or under it where the figures stand beside
  the rate, never shown below the latest, and where it counts anything but every report, which is
  the pad's polling rate as it stands, a word on what under them: for an XInput pad, whose state
  changes are all it counts, the hint to rotate a stick, which changes in every report as it
  moves, so the rate then reaches the pad's; or that a browser's polling caps it. Where every
  report's time is known, from the latest intervals between reports the median, the jitter
  (p99−median) and the longest gap, to two decimals and set right, so their points line up, beside
  a histogram of them, low enough that the card is as tall as the others in a row, named for
  screen readers by how many it counts and their median, and under it how many were longer than it
  reaches, on a line it keeps while none were, so the card never changes its height as they come
  and go. Those need every report's time: WebHID passes each one on, and the engine's full stream
  does, so while the card shows it asks the engine for the full stream of a pad whose reports it
  counts, and gives the thinned one back after. An XInput pad's state changes are not reports, so
  it has its rate alone. Tinted with the accent, since it shows what most testers cannot. Its "?",
  beside its title, says what the polling rate is and what this source counts of it, by the
  contract's value, with Read more to that part of Help's Polling rate article, and Jitter has a
  "?" of its own, so the card carries no notes.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { GamepadClock } from '$lib/input/gamepad-clock';
  import { getWebHid } from '$lib/input/webhid';
  import { EXPLAINED, rateExplained } from '$lib/help/explain';
  import { ReportIntervals, type IntervalSummary } from '$lib/model/intervals';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import Explain from './Explain.svelte';
  import Icon from './Icon.svelte';
  import {
    chooseWebHid,
    hasWebHid,
    onPhoneOrTablet,
    sourceChoice,
    webHidOffered
  } from './pad-source';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();
  const engine = getEngine();
  const gamepad = getGamepad();
  const screen = getScreen();
  const webhid = getWebHid();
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
  const isGamepadLive = $derived(
    kind === 'none' &&
      controller.info.source === 'gamepad' &&
      controller.info.recording === undefined &&
      !controller.info.keyboard
  );
  const mobile = $derived(screen.phone || onPhoneOrTablet());
  const offered = $derived(
    kind === 'none' &&
      !mobile &&
      controllers.sources.webhid === 'live' &&
      (webHidOffered(controller.info, controllers, screen) ||
        sourceChoice(controller.info, controllers))
  );
  const offerWhereDialog = $derived(isGamepadLive && !mobile && !offered && !hasWebHid());
  const rate = $derived(controller.rate);
  /** Whether every report's time is known, so the intervals between them are: not while an engine
   * pad's stream is thinned, before the engine answers the card or once the Raw tab's box thins
   * it again. */
  const timed = $derived(
    (kind === 'reports' || kind === 'capped') && controller.info.stream !== 'thinned'
  );

  // On-demand browser-sampled polling measurement for Gamepad API readings: sleeps on low-cost
  // requestAnimationFrame while the pad is idle and bursts via MessageChannel for 1.2s whenever a
  // timestamp advances or an axis moves, catching ~4 ms (~250 Hz) browser polls with near-zero
  // idle CPU usage.
  let apiHz = $state<number | undefined>();
  let apiHighest = $state(0);
  let apiFrozen = $state(false);
  let apiSpread: IntervalSummary | undefined = $state.raw();

  $effect(() => {
    const dev = controller;
    if (!isGamepadLive) {
      apiHz = undefined;
      apiHighest = 0;
      apiFrozen = false;
      apiSpread = undefined;
      return;
    }

    const clock = new GamepadClock();
    const intervals = new ReportIntervals();
    const stamps: number[] = [];
    const channel = new MessageChannel();
    let stopped = false;
    let bursting = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rafId = 0;
    let lastChangeAt = 0;
    let lastRawStamp: number | null = null;
    let prevAxes: number[] | null = null;
    let frozenFrames = 0;

    apiHz = undefined;
    apiHighest = 0;
    apiFrozen = false;
    apiSpread = undefined;

    const flushTimer = setInterval(() => {
      const nowMs = performance.now();
      while (stamps.length > 0 && nowMs - stamps[0] > 750) stamps.shift();
      if (stamps.length >= 8) {
        const spanSec = (stamps[stamps.length - 1] - stamps[0]) / 1000;
        if (spanSec >= 0.15) {
          const measured = Math.round((stamps.length - 1) / spanSec);
          if (measured > 0 && measured <= 1000) {
            apiHz = measured;
            if (measured > apiHighest) apiHighest = measured;
          }
        }
      } else {
        apiHz = undefined;
      }
      apiSpread = intervals.summary();
    }, 300);

    const sample = (): boolean => {
      const idx = gamepad.indexOf(dev.info.id);
      const gp = idx !== undefined ? navigator.getGamepads?.()[idx] : null;
      if (!gp) return false;
      const nowMs = performance.now();
      if (gp.timestamp !== lastRawStamp) {
        const hadPrev = lastRawStamp !== null;
        lastRawStamp = gp.timestamp;
        frozenFrames = 0;
        if (apiFrozen) apiFrozen = false;
        const us = clock.at(gp.timestamp, nowMs);
        if (hadPrev) {
          intervals.add(us);
          stamps.push(us / 1000);
          while (stamps.length > 260) stamps.shift();
        }
        prevAxes = Array.from(gp.axes.slice(0, 4));
        return hadPrev;
      }
      if (prevAxes) {
        for (let i = 0; i < Math.min(4, gp.axes.length); i++) {
          if (Math.abs((gp.axes[i] ?? 0) - (prevAxes[i] ?? 0)) > 0.015) {
            frozenFrames++;
            if (frozenFrames >= 30 && apiHz === undefined) apiFrozen = true;
            prevAxes = Array.from(gp.axes.slice(0, 4));
            return true;
          }
        }
      }
      prevAxes = Array.from(gp.axes.slice(0, 4));
      return false;
    };

    const startIdleRaf = () => {
      if (stopped || bursting) return;
      const onFrame = () => {
        if (stopped || bursting) return;
        if (!document.hidden && sample()) {
          bursting = true;
          lastChangeAt = performance.now();
          timer = setTimeout(() => {
            if (!stopped && bursting) channel.port2.postMessage(null);
          }, 1.5);
          return;
        }
        rafId = requestAnimationFrame(onFrame);
      };
      rafId = requestAnimationFrame(onFrame);
    };

    channel.port1.onmessage = () => {
      if (stopped || !bursting) return;
      if (document.hidden) {
        bursting = false;
        clearTimeout(timer);
        intervals.break();
        startIdleRaf();
        return;
      }
      if (sample()) {
        lastChangeAt = performance.now();
        // Back off 1.5 ms after each timestamp change so ~4 ms (~250 Hz) polls are caught without
        // spinning navigator.getGamepads() on the main thread.
        timer = setTimeout(() => {
          if (!stopped && bursting) channel.port2.postMessage(null);
        }, 1.5);
        return;
      }
      // Check at 1 ms intervals for up to 30 ms after the last change, then drop back to idle rAF.
      if (performance.now() - lastChangeAt < 30) {
        timer = setTimeout(() => {
          if (!stopped && bursting) channel.port2.postMessage(null);
        }, 1);
      } else {
        bursting = false;
        startIdleRaf();
      }
    };

    startIdleRaf();

    return () => {
      stopped = true;
      bursting = false;
      clearTimeout(timer);
      cancelAnimationFrame(rafId);
      clearInterval(flushTimer);
      channel.port1.onmessage = null;
      channel.port1.close();
      channel.port2.close();
    };
  });

  const apiTallest = $derived(apiSpread ? Math.max(1, ...apiSpread.bins) : 1);
  const IDLE_BARS = [16, 24, 38, 70, 96, 58, 30, 18, 13] as const;
</script>

<section class="rate-card cut featured" aria-labelledby="{id}-title" data-tile="rate">
  <div class="head">
    <h3 id="{id}-title">{m.tile_rate()}</h3>
    <!-- What the rate is, and what this source counts of it, by its value. -->
    <Explain explanation={rateExplained(kind, 'card')} />
    <a class="full-test" href={resolve(localizeHref('/polling-rate-test') as Pathname)}>
      <Icon name="gauge" />
      <span>{m.tile_rate_more()}</span>
    </a>
  </div>
  <div class="body">
    {#if kind === 'none'}
      {#if isGamepadLive}
        <div class="api-rate" data-gamepad-polling>
          <div class="line">
            {#if apiHz !== undefined}
              <span class="big num" data-gamepad-rate>
                {apiHz >= 235
                  ? `≥ ${m.tile_rate_hz({ hz: whole.format(apiHz) })}`
                  : m.tile_rate_hz({ hz: whole.format(apiHz) })}
              </span>
              <span class="aside num">
                {m.tile_rate_highest({
                  hz: whole.format(Math.max(apiHighest, apiHz))
                })}
              </span>
              <span class="aside counted">{m.polling_ui_move_sticks()}</span>
            {:else}
              <span class="big cursor-prompt" aria-hidden="true">_</span>
              {#if apiHighest > 0}
                <span class="aside num">
                  {m.tile_rate_highest({ hz: whole.format(apiHighest) })}
                </span>
              {/if}
              <span class="counted">
                {#if apiFrozen}
                  <span class="aside">{m.rate_api_frozen_note()}</span>
                {:else}
                  <span class="roll-prompt">{m.rate_api_idle()}</span>
                {/if}
              </span>
            {/if}
          </div>

          <figure class="histogram api-hist" aria-hidden="true">
            {#if apiSpread && apiSpread.count > 0}
              <svg viewBox="0 0 {apiSpread.bins.length} 32" preserveAspectRatio="none">
                {#each apiSpread.bins as count, i (i)}
                  {#if count > 0}
                    <rect
                      x={i + 0.1}
                      y={32 - Math.max(1, (count / apiTallest) * 32)}
                      width="0.8"
                      height={Math.max(1, (count / apiTallest) * 32)}
                    />
                  {/if}
                {/each}
              </svg>
            {:else}
              <div class="idle-bars">
                {#each IDLE_BARS as h, idx (idx)}
                  <span style:block-size="{h}%" class:peak={h > 65}></span>
                {/each}
              </div>
            {/if}
          </figure>

          <div class="webhid-nudge" data-rate-webhid-prompt>
            {#if !apiFrozen}
              <p class="note">{m.rate_api_capped_note()}</p>
            {/if}
            {#if offered}
              <button
                type="button"
                class="use-webhid"
                onclick={() => chooseWebHid({ webhid, screen, controllers }, controller.info)}
              >
                <Icon name="hid" />
                <span>{m.rate_encourage_webhid()}</span>
              </button>
            {:else if offerWhereDialog}
              <button
                type="button"
                class="use-webhid"
                aria-haspopup="dialog"
                onclick={() => openDialog('webhid')}
              >
                <Icon name="hid" />
                <span>{m.rate_where_webhid()}</span>
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <div class="unavailable" data-rate-unavailable>
          <div class="line">
            <span class="big">—</span>
            <span class="aside">{m.device_rate_none()}</span>
          </div>
          {#if offered}
            <button
              type="button"
              class="use-webhid"
              onclick={() => chooseWebHid({ webhid, screen, controllers }, controller.info)}
            >
              {m.tile_use_webhid()}
            </button>
          {/if}
        </div>
      {/if}
    {:else}
      <div class="now">
        <div class="reading">
          {#if !rate}
            <!-- As the rate and the highest stand once counted, so the card keeps its height. -->
            <div class="line">
              <span class="big">…</span>
              <span class="aside">{m.tile_rate_counting()}</span>
            </div>
          {:else}
            <!-- Now, and at its end the highest it kept since it connected, never below now, and
               under them what is counted where it is not every report. -->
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
                <span class="aside counted">{m.tile_rate_rotate()}</span>
              {:else if rate.kind === 'capped'}
                <span class="aside counted">{m.tile_rate_capped()}</span>
              {/if}
            </div>
          {/if}
        </div>
        {#if timed && spread}
          <dl class="figures num" data-timing-spread>
            <dt>{m.timing_median()}</dt>
            <dd>{figure(spread.median)}</dd>
            <!-- Jitter alone needs explaining, over the rows beside it, which keep their height. -->
            <dt>
              {m.timing_jitter()}<span class="named"
                ><Explain explanation={EXPLAINED.jitter} /></span
              >
            </dt>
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
            <!-- How many ran past the chart, on a line kept while none do, so the card keeps its
               height as they come and go. -->
            <p class="note beyond">
              {#if spread.beyond > 0}
                {m.timing_beyond({ count: whole.format(spread.beyond) })}
              {/if}
            </p>
          </div>
        {:else}
          <p class="note">{m.timing_spread_waiting()}</p>
        {/if}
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
      grid-template-rows: auto 1fr;
      gap: 6px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .unavailable,
    .api-rate {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    .unavailable {
      justify-items: start;
    }

    .cursor-prompt {
      font-family: var(--font-mono);
      font-weight: 800;
    }

    @media (prefers-reduced-motion: no-preference) {
      .cursor-prompt {
        animation: cursor-blink 1s step-end infinite;
      }
    }

    @keyframes cursor-blink {
      50% {
        opacity: 0;
      }
    }

    .roll-prompt {
      display: inline-block;
      padding-block: 1px;
      padding-inline: 7px;
      border-inline-start: 2px solid var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 700;
      line-height: 1.35;
    }

    .api-hist svg {
      block-size: 32px;
    }

    .idle-bars {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      block-size: 32px;
      border-block-end: 1px dashed var(--border);
      direction: ltr;
    }

    .idle-bars span {
      flex: 1;
      border: 1px dashed var(--border);
      border-block-end: 0;
      background: color-mix(in oklab, var(--accent-soft) 45%, transparent);
    }

    .idle-bars span.peak {
      border-color: color-mix(in oklab, var(--accent) 65%, var(--border));
      background: var(--accent-soft);
    }

    .webhid-nudge {
      display: grid;
      justify-items: start;
      gap: 6px;
      padding-block-start: 6px;
      border-block-start: 1px solid var(--border-faint);
    }

    .use-webhid {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 30px;
      padding-inline: 10px;
      border-color: var(--extra-line);
      background: var(--extra-soft);
      color: var(--extra-text);
      font-size: 12px;
      font-weight: 650;
      text-align: start;
    }

    .use-webhid :global(.icon) {
      flex: none;
      inline-size: 13px;
      block-size: 13px;
    }

    .use-webhid:hover {
      background: color-mix(in oklab, var(--extra-soft), var(--extra) 18%);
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
      gap: 2px;
      min-block-size: 24px;
    }

    .full-test {
      margin-inline-start: auto;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      block-size: 22px;
      padding-inline: 8px;
      border: 1px solid color-mix(in oklab, var(--accent) 58%, var(--extra));
      border-radius: 2px;
      background: linear-gradient(
        135deg,
        color-mix(in oklab, var(--accent) 16%, var(--surface)),
        color-mix(in oklab, var(--extra) 18%, var(--surface))
      );
      color: var(--accent-text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
      transition:
        background 140ms ease,
        border-color 140ms ease,
        color 140ms ease,
        box-shadow 140ms ease;
    }

    .full-test :global(.icon) {
      inline-size: 12px;
      block-size: 12px;
    }

    .full-test:hover {
      border-color: var(--accent);
      background: linear-gradient(135deg, var(--fill-start), var(--fill-end));
      color: var(--on-accent);
      box-shadow: 0 0 10px var(--accent-glow);
    }

    :global(:where(:root[data-app])) .full-test {
      display: none;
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

    /* The rate and its figures, then the histogram under them, or beside them where the card is
       wide enough. */
    .body {
      display: grid;
      align-self: center;
      gap: 8px 20px;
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

    /* The rate, and at its end the highest, on one line, so the card is no taller than the others
       in a row; what is counted, where it is not every report, on a line of its own under them. */
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 2px 12px;
    }

    .counted {
      flex-basis: 100%;
    }

    .aside {
      font-size: 12px;
      color: var(--text-muted);
    }

    .figures {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 3px 12px;
      margin: 4px 0 0;
      font-size: 12px;
    }

    .figures dt {
      color: var(--text-muted);
    }

    .named {
      display: inline-flex;
      vertical-align: middle;
      margin-block: -6px;
    }

    /* Set right, each to a hundredth, so their points line up. */
    .figures dd {
      margin: 0;
      text-align: end;
    }

    /* Where the card is narrow, the figures beside the rate rather than under it, from its top, so
       the card is no taller than it needs to be, and the highest under the rate, clear of them. */
    @container (width >= 22rem) and (width < 34rem) {
      .now {
        grid-template-columns: minmax(0, 1fr) max-content;
        align-items: start;
        column-gap: 20px;
      }

      .figures {
        margin: 0;
      }

      .line {
        display: grid;
        justify-items: start;
      }
    }

    .chart {
      display: grid;
      gap: 3px;
      min-inline-size: 0;
    }

    .histogram {
      display: grid;
      gap: 3px;
      min-inline-size: 0;
      margin: 0;
    }

    /* Left to right in every language, as a time axis; low enough that the card, the figures over
       it, is as tall as the others in a row. */
    .histogram svg {
      display: block;
      inline-size: 100%;
      block-size: 48px;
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
      line-height: 1.25;
      color: var(--text-muted);
      direction: ltr;
    }

    .note {
      margin: 0;
      font-size: 11px;
      line-height: 1.25;
      color: var(--text-muted);
    }

    .beyond {
      min-block-size: 1lh;
    }

    @media (forced-colors: active) {
      .histogram rect {
        fill: CanvasText;
      }
    }
  }
</style>
