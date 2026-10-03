<!--
  The Timing tab (docs/plan.md, Details panel): the polling rate, labelled by what the source
  counts, with the average interval it makes; from every report's time, where the source passes
  them on, the median interval, the jitter (p99 − median), the longest gap and a histogram; why
  padbench shows no latency figure; and every chatter bounce, with how the source's readings
  bound what it can see, or, through the Gamepad API, why chatter is not counted there. WebHID
  passes on every report. The engine thins its stream, so while this tab is open it asks for the
  full stream of a pad whose reports it counts, and gives it back after.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getWebHid } from '$lib/input/webhid';
  import type { IntervalSummary } from '$lib/model/intervals';
  import type { LabelSet } from '$lib/model/controls';
  import { countsChatter } from '$lib/model/stats';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { webHidOffered, chooseWebHid } from '../pad-source';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { LABEL_MARK } from '../control-glyph';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const screen = getScreen();
  /** The family whose words the pad prints, for its controls' names. */
  const printed = $derived(screen.recognise(controller.info).printed);

  const controllers = getControllers();
  const webhid = getWebHid();
  const engine = getEngine();

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const ms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });

  let now = $state(0);
  /** The latest intervals' summary, read twice a second. */
  let spread: IntervalSummary | undefined = $state.raw();
  onMount(() => {
    now = performance.now() * 1000;
    spread = controller.intervals.summary();
    const clock = setInterval(() => (now = performance.now() * 1000), 1000);
    const reader = setInterval(() => (spread = controller.intervals.summary()), 500);
    return () => {
      clearInterval(clock);
      clearInterval(reader);
    };
  });

  let chatter: HTMLElement | undefined = $state();

  // The chatter line under the Controller tab's buttons opens the tab at its list of bounces.
  $effect(() => {
    if (screen.part !== 'chatter') return;
    void tick().then(() => {
      chatter?.scrollIntoView({ block: 'start' });
      screen.part = undefined;
    });
  });

  // An engine pad sends every report's row only in its full stream, which this tab asks for
  // while it is open, and gives back after, unless the pad was already on it. Only the pad shown
  // reruns this: the engine answers with a new device line, which must not give it back.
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
  const tallest = $derived(spread ? Math.max(1, ...spread.bins) : 1);

  const info = $derived(controller.info);
  const kind = $derived(info.capabilities.reportRate);
  const rate = $derived(controller.rate);
  const changes = $derived(info.capabilities.buttonChanges);

  function label(id: string): string {
    const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
    return control ? deviceLabel(control, { labels, printed }) : id;
  }

  const count = $derived.by(() => {
    void controller.version;
    return controller.stats.bounceCount;
  });

  const bounces = $derived.by(() => {
    void controller.version;
    return controller.stats.chatter.map((bounce) => ({
      key: `${bounce.control} ${bounce.t}`,
      control: { id: bounce.control, text: label(bounce.control) },
      text: m.chatter_bounce({
        control: LABEL_MARK,
        ms: ms.format(bounce.gapUs / 1000),
        seconds: whole.format(Math.max(0, (now - bounce.t) / 1_000_000))
      })
    }));
  });

  function reset(): void {
    controller.stats.resetCounts();
    controller.version++;
  }
</script>

<section>
  <h3>{m.tile_rate()}</h3>
  {#if kind === 'none'}
    <p class="lead">{m.tile_unmeasurable()}</p>
    <p class="note">{m.timing_unmeasurable()}</p>
    {#if webHidOffered(info, controllers, screen)}
      <p>
        <button type="button" onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
          >{m.tile_use_webhid()}</button
        >
      </p>
    {/if}
  {:else if !rate}
    <p class="lead">{m.tile_rate_counting()}</p>
  {:else if rate.kind === 'state_changes'}
    <p class="lead" data-timing-rate>{m.tile_rate_hz({ hz: whole.format(rate.hz) })}</p>
    <p class="note">{m.timing_changes()}</p>
  {:else}
    <p class="lead" data-timing-rate>{m.tile_rate_hz({ hz: whole.format(rate.hz) })}</p>
    <dl>
      <dt>{m.timing_counts()}</dt>
      <dd>{rate.kind === 'capped' ? m.tile_rate_capped() : m.tile_rate_reports()}</dd>
      <dt>{m.timing_interval()}</dt>
      <dd class="num">{m.timing_ms({ ms: ms.format(rate.hz > 0 ? 1000 / rate.hz : 0) })}</dd>
    </dl>
  {/if}
  {#if kind === 'reports' || kind === 'capped'}
    {#if spread}
      <dl data-timing-spread>
        <dt>{m.timing_median()}</dt>
        <dd class="num">{msOf(spread.median)}</dd>
        <dt>{m.timing_jitter()}</dt>
        <dd class="num" data-jitter>{msOf(spread.jitter)}</dd>
        <dt>{m.timing_longest()}</dt>
        <dd class="num" data-longest>{msOf(spread.longest)}</dd>
      </dl>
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
    {:else}
      <p class="note">{m.timing_spread_waiting()}</p>
    {/if}
  {/if}
</section>

<section>
  <h3>{m.timing_latency()}</h3>
  <p class="note">{m.timing_latency_note()}</p>
</section>

<section id="chatter" bind:this={chatter}>
  <h3>{m.timing_chatter()}</h3>
  {#if !countsChatter(changes)}
    <p class="lead">{m.tile_unmeasurable()}</p>
    <p class="note">{m.timing_chatter_unmeasurable()}</p>
    {#if webHidOffered(info, controllers, screen)}
      <p>
        <button type="button" onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
          >{m.tile_use_webhid()}</button
        >
      </p>
    {/if}
  {:else}
    <p class="note">
      {changes.kind === 'complete'
        ? m.timing_chatter_complete()
        : m.timing_chatter_sampled({ ms: ms.format(changes.intervalUs / 1000) })}
    </p>
    <p class="lead num">{m.timing_chatter_count({ count: whole.format(count) })}</p>
    {#if bounces.length > 0}
      <ul>
        {#each bounces as bounce (bounce.key)}
          <li><LabelledMessage message={bounce.text} controls={[bounce.control]} {labels} /></li>
        {/each}
      </ul>
    {/if}
    <p><button type="button" onclick={reset}>{m.buttons_reset()}</button></p>
  {/if}
</section>

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
    }

    .lead {
      font-size: 18px;
      font-weight: 700;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      /* One label column for both lists of figures, so their values line up. */
      grid-template-columns: minmax(0, 11rem) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
    }

    .histogram {
      display: grid;
      gap: 4px;
      margin: 0;
    }

    /* Left to right in every language, as a time axis. */
    .histogram svg {
      display: block;
      inline-size: 100%;
      block-size: 80px;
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

    @media (forced-colors: active) {
      .histogram rect {
        fill: CanvasText;
      }
    }

    ul {
      display: grid;
      gap: 3px;
      margin: 0;
      padding-inline-start: 1.1em;
      font-size: 12px;
    }
  }
</style>
