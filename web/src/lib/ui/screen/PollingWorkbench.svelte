<!--
  Detailed UI workbench for /polling-rate-test:
  - Top left card: P1–P4 switcher, split Input controller preview (with LT/RT/LS/RS callouts & 10s
    round bar) beside a 20×20 (400-cell) expected-reports arrival matrix and live Hz counter.
  - Top right dark instrument card: snapped tier Hz hero, 7-tier strip (125–8000 Hz / 8–.125 ms),
    Measured / Jitter / Packet loss summary, and WebHID connect/switch CTA.
  - Bottom left card: log-scale report interval distribution histogram (0.125–16 ms / 8000–62.5 Hz)
    with Min / Median / 99% callouts and legend.
  - Bottom right card: 4-round comparison table (cable / USB port / Bluetooth / distance slots).
  Measurement logic will be wired in a follow-up pass; currently UI-only shell.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { nameOf } from '../names';
  import { chooseWebHid, hasWebHid, pickInWebHid } from '../pad-source';
  import { getScreen } from './screen-state.svelte';
  import { intoHelp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();
  const devices = $derived(screen.shownOf(controllers));
  const controller = $derived(devices.find((c) => c.info.id === screen.chosen));

  let hid = $state(false);
  let selectedSlot = $state(0);
  onMount(() => {
    hid = hasWebHid();
  });

  const SLOTS = [0, 1, 2, 3] as const;
  const MATRIX_CELLS = Array.from({ length: 400 }, (_, i) => i);
  const TIERS = [
    { hz: '125', ms: '8' },
    { hz: '250', ms: '4' },
    { hz: '500', ms: '2' },
    { hz: '1000', ms: '1' },
    { hz: '2000', ms: '.5' },
    { hz: '4000', ms: '.25' },
    { hz: '8000', ms: '.125' }
  ] as const;
  const HIST_TICKS = [
    { ms: '.125', hz: '8000' },
    { ms: '0.25', hz: '4000' },
    { ms: '0.5', hz: '2000' },
    { ms: '1', hz: '1000' },
    { ms: '2', hz: '500' },
    { ms: '4', hz: '250' },
    { ms: '8', hz: '125' },
    { ms: '16', hz: '62.5' }
  ] as const;
  const HIST_BARS = [
    8, 5, 4, 6, 4, 8, 5, 4, 6, 5, 4, 8, 6, 5, 4, 10, 8, 12, 16, 28, 72, 24, 14, 10, 6, 5, 6, 10, 14,
    12, 8, 5
  ] as const;
  const ROUNDS = [
    { num: 1, hint: m.polling_ui_slot_1 },
    { num: 2, hint: m.polling_ui_slot_2 },
    { num: 3, hint: m.polling_ui_slot_3 },
    { num: 4, hint: m.polling_ui_slot_4 }
  ] as const;

  const rated = $derived(
    controller !== undefined && controller.info.capabilities.reportRate !== 'none'
  );
  const href = (path: string) => resolve(localizeHref(path) as Pathname);
  const padTitle = $derived(controller ? nameOf(controller, controllers) : m.wb_waiting_hint());
</script>

<section class="tool-wb" aria-labelledby="polling-h1" data-tool-page="polling">
  <div class="banner">
    <h1 id="polling-h1">{m.polling_h1()}</h1>
    <div class="banner-right">
      <span class="platforms">WebHID · 125–8,000 Hz</span>
      <a class="full-link" href={href('/')}>{m.wb_open_full()} →</a>
    </div>
  </div>

  <!-- TOP ROW: Input + 400-Report Matrix (left) | Dark Result Instrument (right) -->
  <div class="top-grid" data-empty-pad={controller ? undefined : ''}>
    <article class="card cut main-card">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true">∿</span>
          <h2>{m.polling_ui_title()}</h2>
        </div>
        <span class="status-pill" class:live={controller !== undefined}>
          {controller ? m.drift_ui_connected() : m.drift_ui_waiting()}
        </span>
      </div>

      <div class="sub-bar">
        <div class="slot-group" role="group" aria-label={m.controllers_heading()}>
          {#each SLOTS as idx (idx)}
            {@const dev = devices[idx]}
            <button
              type="button"
              class="slot-btn"
              class:active={dev ? dev.info.id === controller?.info.id : selectedSlot === idx}
              onclick={() => {
                selectedSlot = idx;
                if (dev) screen.choose(dev.info.id);
              }}
            >
              <span class="slot-dot" class:on={dev !== undefined}></span>
              P{idx + 1}
            </button>
          {/each}
        </div>
        <span class="pad-label">{padTitle}</span>
        <button type="button" class="reset-btn">{m.drift_ui_reset()}</button>
      </div>

      <div class="split-body">
        <!-- Left sub-panel: Input controller preview + 10s round bar -->
        <div class="input-pane">
          <div class="pane-head">
            <div class="pane-title">
              <span>{m.polling_ui_input()}</span>
              <span class="hid-badge">● WebHID</span>
            </div>
            <span class="pane-sub">{m.polling_ui_every_report()}</span>
          </div>

          <div class="pad-grid-bg" aria-hidden="true">
            <span class="callout tl">LT<br />0%</span>
            <span class="callout tr">RT<br />0%</span>
            <span class="callout bl">{m.drift_ui_left_stick()}<br />0.00</span>
            <span class="callout br">{m.drift_ui_right_stick()}<br />0.00</span>
            <div class="pad-wrap">
              <PadFrame layout="pad"><Pad pad={PADS.xbox} labels="xbox" /></PadFrame>
            </div>
          </div>

          <div class="still-note">
            <strong>{m.polling_ui_keep_still()}</strong>
            <span>{m.polling_ui_keep_still_body()}</span>
          </div>

          <div class="round-bar">
            <span class="round-label">{m.polling_ui_round()}</span>
            <div class="progress-track"><span class="progress-fill"></span></div>
            <span class="round-time">0.0 / 10 s</span>
          </div>
        </div>

        <!-- Right sub-panel: 400-cell expected reports matrix -->
        <div class="matrix-pane">
          <div class="pane-head">
            <strong>{m.polling_ui_matrix_title()}</strong>
            <span class="pane-sub">{m.polling_ui_missed({ count: '0' })}</span>
          </div>

          <div class="matrix-grid" aria-hidden="true">
            {#each MATRIX_CELLS as cell (cell)}
              <span class="cell"></span>
            {/each}
          </div>

          <div class="live-hz-row">
            <div class="hz-num">— <small>Hz</small></div>
            <span class="pane-sub">{m.polling_ui_reports_sec()}</span>
          </div>

          <div class="matrix-legend">
            <div class="leg-group">
              <span><i class="sq arrived"></i>{m.polling_ui_leg_arrived()}</span>
              <span><i class="sq missed"></i>{m.polling_ui_leg_missed()}</span>
              <span><i class="sq stalled"></i>{m.polling_ui_leg_stalled()}</span>
            </div>
            <span>{m.polling_ui_cell_unit()}</span>
          </div>
        </div>
      </div>
    </article>

    <!-- TOP RIGHT DARK INSTRUMENT CARD: Test Result -->
    <article class="card cut dark-inst">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true">↗</span>
          <h2>{m.polling_ui_result_title()}</h2>
        </div>
        <span class="ok-pill">
          <span class="ok-dot"></span>
          {rated ? m.drift_ui_connected() : m.wb_standby()}
        </span>
      </div>

      <div class="result-hero">
        <div class="result-top">
          <span>{m.polling_ui_rate_label()}</span>
          <span>{m.polling_ui_webhid_measured()}</span>
        </div>
        <div class="result-big">— <small>Hz</small></div>
        <p class="result-hint">{m.polling_ui_snap_hint()}</p>
      </div>

      <div class="tier-section">
        <div class="tier-strip">
          {#each TIERS as tier (tier.hz)}
            <div class="tier-col">
              <span class="tier-hz">{tier.hz}</span>
              <span class="tier-box"></span>
              <span class="tier-ms">{tier.ms}</span>
            </div>
          {/each}
        </div>
        <div class="tier-captions">
          <span>{m.polling_ui_tier_top()}</span>
          <span>{m.polling_ui_tier_bottom()}</span>
        </div>
      </div>

      <dl class="dark-metrics">
        <div>
          <dt>{m.polling_ui_measured()}</dt>
          <dd>— Hz</dd>
        </div>
        <div>
          <dt>{m.polling_ui_jitter()}</dt>
          <dd>— ms</dd>
        </div>
        <div>
          <dt>{m.polling_ui_loss()}</dt>
          <dd class="ok-val">—%</dd>
        </div>
      </dl>

      <div class="result-foot">
        {#if controller && !rated}
          <p class="foot-note">{m.polling_gamepad_note()}</p>
          {#if hid}
            <button
              type="button"
              class="cta-btn"
              onclick={() => void chooseWebHid({ webhid, screen, controllers }, controller.info)}
            >
              <Icon name="hid" /><span>{m.polling_switch_webhid()}</span>
            </button>
          {:else}
            <p class="foot-note">{m.polling_no_webhid()}</p>
          {/if}
        {:else if !controller && hid}
          <button type="button" class="cta-btn" onclick={() => void pickInWebHid({ webhid })}>
            <Icon name="plus" /><span>{m.polling_webhid_cta()}</span>
          </button>
        {:else}
          <div class="verdict-line">
            <span class="verdict-icon" aria-hidden="true">i</span>
            <span>{m.polling_ui_verdict_standby()}</span>
          </div>
        {/if}
      </div>
    </article>
  </div>

  <!-- BOTTOM ROW: Interval Histogram (left) | Round Comparison Table (right) -->
  <div class="bottom-grid">
    <article class="card cut dist-card">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true">▥</span>
          <div>
            <h2>{m.polling_ui_dist_title()}</h2>
            <p class="sub-note">{m.polling_ui_dist_sub()}</p>
          </div>
        </div>
        <span class="count-pill">{m.polling_ui_intervals_count({ count: '0' })}</span>
      </div>

      <div class="dist-stats">
        <div>
          <span>{m.polling_ui_stat_min()}</span>
          <strong>— ms</strong>
        </div>
        <div>
          <span>{m.polling_ui_stat_median()}</span>
          <strong>— ms</strong>
        </div>
        <div>
          <span>{m.polling_ui_stat_p99()}</span>
          <strong>— ms</strong>
        </div>
      </div>

      <div class="hist-chart" aria-hidden="true">
        <div class="hist-bars">
          {#each HIST_BARS as h, i (i)}
            <span class="h-bar" class:late={i >= 26} style:block-size="{h}%"></span>
          {/each}
        </div>
        <div class="hist-ticks">
          {#each HIST_TICKS as tick (tick.ms)}
            <div class="tick">
              <span class="t-ms">{tick.ms}</span>
              <span class="t-hz">{tick.hz}</span>
            </div>
          {/each}
        </div>
      </div>

      <div class="dist-legend">
        <div class="leg-group">
          <span><i class="sq arrived"></i>{m.polling_ui_leg_ontime()}</span>
          <span><i class="sq missed"></i>{m.polling_ui_leg_late()}</span>
          <span><i class="sq-line"></i>{m.polling_ui_leg_tier()}</span>
        </div>
        <span class="xaxis-hint">{m.polling_ui_xaxis_hint()}</span>
      </div>
    </article>

    <article class="card cut rounds-card">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true">≡</span>
          <div>
            <h2>{m.polling_ui_rounds_title()}</h2>
            <p class="sub-note">{m.polling_ui_rounds_sub()}</p>
          </div>
        </div>
        <span class="count-pill">{m.polling_ui_rounds_count({ count: '0' })}</span>
      </div>

      <div class="table-wrap">
        <table class="rounds-table">
          <thead>
            <tr>
              <th>{m.polling_ui_col_round()}</th>
              <th>{m.polling_ui_col_conn()}</th>
              <th>{m.polling_ui_rate_label()}</th>
              <th>{m.polling_ui_jitter()}</th>
              <th>{m.polling_ui_loss()}</th>
            </tr>
          </thead>
          <tbody>
            {#each ROUNDS as row (row.num)}
              <tr>
                <td class="mono muted">{row.num}</td>
                <td class="muted">{row.hint()}</td>
                <td class="mono muted">—</td>
                <td class="mono muted">—</td>
                <td class="mono muted">—</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="rounds-foot">
        <span>{m.polling_ui_rounds_footer()}</span>
        <a
          class="missing"
          href={href(NOT_DETECTED)}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
        >
          {m.landing_missing()}
        </a>
      </div>
    </article>
  </div>
</section>

<style>
  @layer components {
    .tool-wb {
      display: grid;
      gap: 14px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 6px 4px;
      padding-inline: 20px;
    }

    .banner {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px 16px;
    }

    .banner-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
    }

    h1 {
      margin: 0;
      font-size: clamp(22px, 2.3vw, 28px);
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.02em;
      color: var(--text);
    }

    .platforms {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--extra-text);
    }

    .full-link,
    .missing {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .full-link:hover,
    .missing:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .top-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }

    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }

    @media (max-width: 64em) {
      .top-grid,
      .bottom-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--extra);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      min-inline-size: 0;
    }

    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
    }

    .head-title {
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }

    .head-icon {
      display: grid;
      place-items: center;
      inline-size: 22px;
      block-size: 22px;
      border: 1px solid var(--border-subtle);
      background: var(--extra-soft);
      color: var(--extra-text);
      font-size: 12px;
      flex: none;
    }

    h2 {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
    }

    .sub-note {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .status-pill,
    .count-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .status-pill.live {
      border-color: var(--good);
      background: color-mix(in oklab, var(--good) 12%, transparent);
      color: var(--good);
    }

    .sub-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }

    .slot-group {
      display: inline-flex;
      gap: 2px;
      padding: 2px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .slot-btn {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 24px;
      padding-inline: 8px;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
    }

    .slot-btn.active {
      background: var(--surface);
      color: var(--text);
    }

    .slot-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--border);
    }

    .slot-dot.on {
      background: var(--good);
    }

    .pad-label {
      flex: 1;
      min-inline-size: 8rem;
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .reset-btn {
      --cut-control: 0px;
      min-block-size: 28px;
      padding-inline: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
    }

    .reset-btn:hover {
      background: var(--accent-soft);
      border-color: var(--accent);
    }

    /* Split body inside top-left card */
    .split-body {
      display: grid;
      grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
      gap: 14px;
      border-block-start: 1px solid var(--border-subtle);
      padding-block-start: 12px;
    }

    @media (max-width: 48em) {
      .split-body {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .input-pane,
    .matrix-pane {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      min-inline-size: 0;
    }

    .matrix-pane {
      padding-inline-start: 14px;
      border-inline-start: 1px solid var(--border-faint);
    }

    @media (max-width: 48em) {
      .matrix-pane {
        padding-inline-start: 0;
        padding-block-start: 12px;
        border-inline-start: 0;
        border-block-start: 1px solid var(--border-faint);
      }
    }

    .pane-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
    }

    .pane-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      color: var(--text);
    }

    .hid-badge {
      padding: 1px 6px;
      border: 1px solid var(--extra-line);
      background: var(--extra-soft);
      color: var(--extra-text);
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 600;
    }

    .pane-sub {
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .pad-grid-bg {
      position: relative;
      display: grid;
      place-items: center;
      padding: 20px 28px;
      border: 1px solid var(--border-subtle);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(
          to right,
          color-mix(in oklab, var(--border) 25%, transparent) 1px,
          transparent 1px
        ),
        linear-gradient(
          to bottom,
          color-mix(in oklab, var(--border) 25%, transparent) 1px,
          transparent 1px
        );
      background-size: 18px 18px;
      user-select: none;
    }

    .pad-wrap {
      inline-size: min(100%, 230px);
    }

    .callout {
      position: absolute;
      font-family: var(--font-mono);
      font-size: 10.5px;
      line-height: 1.3;
      color: var(--text-muted);
    }

    .callout.tl {
      inset-block-start: 10px;
      inset-inline-start: 12px;
    }

    .callout.tr {
      inset-block-start: 10px;
      inset-inline-end: 12px;
      text-align: end;
    }

    .callout.bl {
      inset-block-end: 14px;
      inset-inline-start: 12px;
    }

    .callout.br {
      inset-block-end: 14px;
      inset-inline-end: 12px;
      text-align: end;
    }

    .still-note {
      display: grid;
      gap: 2px;
      font-size: 12px;
    }

    .still-note strong {
      color: var(--text);
    }

    .still-note span {
      color: var(--text-muted);
      font-size: 11.5px;
    }

    .round-bar {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .progress-track {
      block-size: 6px;
      background: var(--surface-raised);
      border: 1px solid var(--border-subtle);
      overflow: hidden;
    }

    .progress-fill {
      display: block;
      inline-size: 0%;
      block-size: 100%;
      background: var(--good);
    }

    /* 20x20 matrix */
    .matrix-grid {
      display: grid;
      grid-template-columns: repeat(20, minmax(0, 1fr));
      gap: 3px;
      padding: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .cell {
      aspect-ratio: 1;
      border-radius: 2px;
      background: color-mix(in oklab, var(--extra) 26%, var(--surface));
    }

    .live-hz-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .hz-num {
      font-family: var(--font-mono);
      font-size: 28px;
      font-weight: 700;
      line-height: 1;
      color: var(--text);
    }

    .hz-num small {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-muted);
    }

    .matrix-legend,
    .dist-legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      font-size: 11px;
      color: var(--text-muted);
    }

    .leg-group {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
    }

    .leg-group span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .sq {
      display: inline-block;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 2px;
    }

    .sq.arrived {
      background: var(--extra);
    }

    .sq.missed {
      background: var(--warn);
    }

    .sq.stalled {
      border: 1px solid var(--border);
      background: transparent;
    }

    .sq-line {
      display: inline-block;
      inline-size: 0;
      block-size: 10px;
      border-inline-start: 1.5px dashed var(--text-muted);
    }

    /* Dark Test Result Instrument */
    .dark-inst {
      --cut-fill: #0d1219;
      --cut-line: #233041;
      --cut-notch: #34d399;
      color: #e6eef7;
    }

    .dark-inst h2 {
      color: #f3f7fc;
    }

    .dark-inst .head-icon {
      border-color: #26364a;
      background: rgba(52, 211, 153, 0.14);
      color: #34d399;
    }

    .ok-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border: 1px solid rgba(52, 211, 153, 0.35);
      background: rgba(52, 211, 153, 0.12);
      color: #34d399;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
    }

    .ok-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: #34d399;
    }

    .result-hero {
      display: grid;
      gap: 4px;
    }

    .result-top {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #93a4b8;
    }

    .result-big {
      font-family: var(--font-mono);
      font-size: 42px;
      font-weight: 700;
      line-height: 1.05;
      color: #34d399;
    }

    .result-big small {
      font-size: 18px;
      font-weight: 500;
      color: #93a4b8;
    }

    .result-hint {
      margin: 0;
      font-size: 11.5px;
      color: #7d90a6;
    }

    .tier-section {
      display: grid;
      gap: 8px;
    }

    .tier-strip {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 5px;
    }

    .tier-col {
      display: grid;
      justify-items: center;
      gap: 5px;
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: #93a4b8;
    }

    .tier-box {
      inline-size: 100%;
      block-size: 38px;
      border: 1px solid #263547;
      background: #17202c;
    }

    .tier-captions {
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: #7d90a6;
    }

    .dark-metrics {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 0;
      padding-block: 10px;
      border-block: 1px solid #1d2938;
    }

    .dark-metrics dt {
      font-size: 11px;
      color: #93a4b8;
    }

    .dark-metrics dd {
      margin: 3px 0 0;
      font-family: var(--font-mono);
      font-size: 16px;
      font-weight: 700;
      color: #f3f7fc;
    }

    .dark-metrics dd.ok-val {
      color: #34d399;
    }

    .result-foot {
      display: grid;
      gap: 8px;
    }

    .foot-note {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: #a9bacd;
    }

    .cta-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-block-size: 36px;
      padding-inline: 14px;
      border: 1px solid #34d399;
      background: rgba(52, 211, 153, 0.14);
      color: #34d399;
      font-weight: 650;
      font-size: 13px;
    }

    .cta-btn:hover {
      background: rgba(52, 211, 153, 0.24);
    }

    .cta-btn :global(.icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    .verdict-line {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #a9bacd;
    }

    .verdict-icon {
      display: grid;
      place-items: center;
      inline-size: 16px;
      block-size: 16px;
      border: 1px solid #34d399;
      border-radius: 50%;
      color: #34d399;
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      flex: none;
    }

    /* Bottom left: Interval distribution */
    .dist-stats {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding-inline: 8px;
      font-family: var(--font-mono);
      font-size: 11.5px;
    }

    .dist-stats > div {
      display: grid;
      gap: 2px;
    }

    .dist-stats span {
      color: var(--text-muted);
    }

    .dist-stats strong {
      color: var(--text);
    }

    .hist-chart {
      display: grid;
      gap: 6px;
    }

    .hist-bars {
      display: flex;
      align-items: flex-end;
      gap: 3px;
      block-size: 112px;
      padding-block-start: 8px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .h-bar {
      flex: 1;
      background: color-mix(in oklab, var(--extra) 42%, var(--surface-raised));
    }

    .h-bar.late {
      background: color-mix(in oklab, var(--warn) 48%, var(--surface-raised));
    }

    .hist-ticks {
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 4px;
      font-family: var(--font-mono);
      font-size: 10.5px;
      text-align: center;
    }

    .tick {
      display: grid;
      gap: 1px;
    }

    .t-ms {
      color: var(--text);
      font-weight: 600;
    }

    .t-hz {
      color: var(--text-muted);
    }

    .xaxis-hint {
      font-size: 11px;
      color: var(--text-muted);
    }

    /* Bottom right: Compare rounds table */
    .table-wrap {
      overflow-x: auto;
    }

    .rounds-table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }

    .rounds-table th,
    .rounds-table td {
      padding: 9px 8px;
      text-align: start;
      border-block-end: 1px solid var(--border-faint);
      white-space: nowrap;
    }

    .rounds-table th {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 650;
      color: var(--text-muted);
      border-block-end-color: var(--border-subtle);
    }

    .mono {
      font-family: var(--font-mono);
    }

    .muted {
      color: var(--text-muted);
    }

    .rounds-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--text-muted);
    }
  }
</style>
