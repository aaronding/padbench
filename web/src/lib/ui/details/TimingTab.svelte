<!--
  The Timing tab (docs/plan.md, Details panel): the polling rate, labelled by what the source
  counts, with the average interval it makes; why padbench shows no latency figure; and every
  chatter bounce, with how the source's readings bound what it can see. The interval spread and
  its histogram come with the report timings the sources pass on later.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { advancedOffered, readInAdvancedMode } from '../advanced';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const ms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });

  let now = $state(0);
  onMount(() => {
    now = performance.now() * 1000;
    const timer = setInterval(() => (now = performance.now() * 1000), 1000);
    return () => clearInterval(timer);
  });

  const info = $derived(controller.info);
  const kind = $derived(info.capabilities.reportRate);
  const rate = $derived(controller.rate);
  const complete = $derived(info.capabilities.buttonChanges.kind === 'complete');

  function label(id: string): string {
    const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
    return control ? deviceLabel(control, info, labels) : id;
  }

  const count = $derived.by(() => {
    void controller.version;
    return controller.stats.bounceCount;
  });

  const bounces = $derived.by(() => {
    void controller.version;
    return controller.stats.chatter.map((bounce) => ({
      key: `${bounce.control} ${bounce.t}`,
      text: m.chatter_bounce({
        control: label(bounce.control),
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
    <p class="lead">{m.tile_rate_unmeasurable()}</p>
    <p class="note">{m.timing_unmeasurable()}</p>
    {#if advancedOffered(info, controllers)}
      <p>
        <button type="button" onclick={() => readInAdvancedMode(webhid, info)}
          >{m.tile_use_advanced()}</button
        >
      </p>
    {/if}
  {:else if !rate}
    <p class="lead">{m.tile_rate_counting()}</p>
  {:else if rate.kind === 'state_changes'}
    <p class="lead" data-timing-rate>{m.tile_rate_changes({ count: whole.format(rate.hz) })}</p>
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
</section>

<section>
  <h3>{m.timing_latency()}</h3>
  <p class="note">{m.timing_latency_note()}</p>
</section>

<section id="chatter">
  <h3>{m.tile_chatter()}</h3>
  <p class="note">
    {complete ? m.timing_chatter_complete() : m.timing_chatter_sampled()}
  </p>
  <p class="lead num">{m.timing_chatter_count({ count: whole.format(count) })}</p>
  {#if bounces.length > 0}
    <ul>
      {#each bounces as bounce (bounce.key)}
        <li>{bounce.text}</li>
      {/each}
    </ul>
  {/if}
  <p><button type="button" onclick={reset}>{m.buttons_reset()}</button></p>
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
      grid-template-columns: minmax(7rem, auto) 1fr;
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

    ul {
      display: grid;
      gap: 3px;
      margin: 0;
      padding-inline-start: 1.1em;
      font-size: 12px;
    }
  }
</style>
