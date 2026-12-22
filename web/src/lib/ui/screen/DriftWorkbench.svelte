<!--
  Detailed UI workbench for /stick-drift-test:
  - Left main card: P1–P4 switcher, zoomed dual circular drift reticles flanking a live-style
    controller outline with leader lines, Left/Right stick offset/direction/jitter readouts,
    interactive dead-zone sliders (UI preview), and legend.
  - Right top dark instrument card: recommended dead zone hero, per-release max offset dot-strip
    against the user's dead-zone slider and 0.10 threshold, and false-move verdict.
  - Right bottom card: last 40 releases sparkline history for L and R sticks.
  Measurement logic will be wired in a follow-up pass; currently UI-only with interactive sliders.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { nameOf } from '../names';
  import { getScreen } from './screen-state.svelte';
  import { intoHelp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  const devices = $derived(screen.shownOf(controllers));
  const controller = $derived(devices.find((c) => c.info.id === screen.chosen));

  // Pure UI state for dead-zone sliders & P1-P4 visual slot selector until measurement logic lands.
  let leftDz = $state(10);
  let rightDz = $state(10);
  let selectedSlot = $state(0);

  const SLOTS = [0, 1, 2, 3] as const;
  const SCALE_TICKS = ['0', '0.05', '0.10', '0.15', '0.20', '0.25', '0.30'] as const;
  const HISTORY_SLOTS = Array.from({ length: 40 }, (_, i) => i);

  // Dead-zone circle radius on the 0.25-full-scale SVG reticle (outer radius = 84).
  const dzRadius = (pct: number) => Math.min(84, (pct / 25) * 84);
  // Position on the 0..0.30 horizontal bar (%).
  const barPos = (pct: number) => Math.min(100, (pct / 30) * 100);

  function resetUi(): void {
    leftDz = 10;
    rightDz = 10;
  }

  const href = (path: string) => resolve(localizeHref(path) as Pathname);
  const padTitle = $derived(controller ? nameOf(controller, controllers) : m.wb_waiting_hint());
</script>

<section class="tool-wb" aria-labelledby="drift-h1" data-tool-page="drift">
  <div class="banner">
    <h1 id="drift-h1">{m.drift_h1()}</h1>
    <div class="banner-right">
      <span class="platforms">{m.site_home_platforms()}</span>
      <a class="full-link" href={href('/')}>{m.wb_open_full()} →</a>
    </div>
  </div>

  <div class="drift-grid" data-empty-pad={controller ? undefined : ''}>
    <!-- LEFT MAIN CARD: Reticles + Controller + Dual Stick Sliders -->
    <article class="card cut main-card">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true">◎</span>
          <h2>{m.drift_ui_title()}</h2>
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
        <button type="button" class="reset-btn" onclick={resetUi}>{m.drift_ui_reset()}</button>
      </div>

      <!-- Grid-paper zoomed reticle + center controller diagram -->
      <div class="visual-stage">
        <div class="reticle-wrap">
          <svg class="reticle" viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="84" class="ring-outer" />
            <circle cx="100" cy="100" r="67.2" class="ring-inner" />
            <line x1="100" y1="12" x2="100" y2="188" class="axis-line" />
            <line x1="12" y1="100" x2="188" y2="100" class="axis-line" />
            <circle cx="100" cy="100" r={dzRadius(leftDz)} class="dz-fill" />
            <circle cx="100" cy="100" r="5" class="center-ring" />
            <circle cx="100" cy="100" r="2.5" class="center-dot" />
            <text x="164" y="34" class="ring-text">0.25</text>
            <text x="172" y="96" class="ring-text">0.20</text>
          </svg>
          <span class="offset-tag">—</span>
        </div>

        <div class="center-pad" aria-hidden="true">
          <span class="leader left"></span>
          <div class="pad-mini">
            <PadFrame layout="pad"><Pad pad={PADS.xbox} labels="xbox" /></PadFrame>
          </div>
          <span class="leader right"></span>
        </div>

        <div class="reticle-wrap">
          <svg class="reticle" viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="84" class="ring-outer" />
            <circle cx="100" cy="100" r="67.2" class="ring-inner" />
            <line x1="100" y1="12" x2="100" y2="188" class="axis-line" />
            <line x1="12" y1="100" x2="188" y2="100" class="axis-line" />
            <circle cx="100" cy="100" r={dzRadius(rightDz)} class="dz-fill" />
            <circle cx="100" cy="100" r="5" class="center-ring" />
            <circle cx="100" cy="100" r="2.5" class="center-dot" />
            <text x="164" y="34" class="ring-text">0.25</text>
            <text x="172" y="96" class="ring-text">0.20</text>
          </svg>
          <span class="offset-tag">—</span>
        </div>
      </div>

      <!-- Dual Stick Metrics & Dead-Zone Sliders -->
      <div class="sticks-split">
        {#each [{ side: 'left', title: m.drift_ui_left_stick(), dz: leftDz, set: (v: number) => (leftDz = v) }, { side: 'right', title: m.drift_ui_right_stick(), dz: rightDz, set: (v: number) => (rightDz = v) }] as stick (stick.side)}
          <div class="stick-col">
            <div class="stick-head">
              <h3>{stick.title}</h3>
              <span class="rest-badge">
                <span class="rest-dot"></span>
                {controller ? m.drift_ui_rest_in_dz() : m.wb_standby()}
              </span>
            </div>
            <dl class="metric-row">
              <div>
                <dt>{m.drift_ui_max_offset()}</dt>
                <dd class="accent-val">—</dd>
              </div>
              <div>
                <dt>{m.drift_ui_direction()}</dt>
                <dd>{m.drift_ui_centered()}</dd>
              </div>
              <div>
                <dt>{m.drift_ui_rest_jitter()}</dt>
                <dd>±0.000</dd>
              </div>
            </dl>
            <label class="dz-control">
              <span class="dz-label">{m.drift_ui_deadzone()}</span>
              <input
                type="range"
                min="0"
                max="30"
                step="1"
                value={stick.dz}
                oninput={(e) => stick.set(Number(e.currentTarget.value))}
              />
              <span class="dz-val"
                ><strong>{stick.dz}%</strong>
                <small>{(stick.dz / 100).toFixed(2)}</small></span
              >
            </label>
            <div class="coord-line">0.000, 0.000 → <span>0, 0</span></div>
          </div>
        {/each}
      </div>

      <div class="legend-bar">
        <div class="legend-items">
          <span><i class="leg-ring"></i>{m.drift_ui_legend_releases()}</span>
          <span><i class="leg-dot"></i>{m.drift_ui_legend_rest()}</span>
          <span><i class="leg-max"></i>{m.drift_ui_legend_max()}</span>
          <span><i class="leg-thresh"></i>{m.drift_ui_legend_threshold()}</span>
        </div>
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

    <!-- RIGHT COLUMN: Dark Dead-Zone Guide + Per-Release History -->
    <div class="right-col">
      <!-- Dark Instrument Card: Dead Zone Recommendation -->
      <article class="card cut dark-inst">
        <div class="card-head dark-head">
          <div class="head-title">
            <span class="head-icon" aria-hidden="true">◎</span>
            <h2>{m.drift_ui_dz_title()}</h2>
          </div>
          <span class="ok-pill">
            <span class="ok-dot"></span>
            {controller ? m.drift_ui_dz_status_ok() : m.wb_standby()}
          </span>
        </div>

        <div class="rec-hero">
          <div class="rec-main">
            <span class="rec-label">{m.drift_ui_dz_recommended()}</span>
            <span class="rec-big">—%</span>
          </div>
          <div class="rec-sides">
            <div class="rec-pair">
              <span>{m.drift_ui_side_l()} <strong>—%</strong></span>
              <span>{m.drift_ui_side_r()} <strong>—%</strong></span>
            </div>
            <span class="rec-hint">{m.drift_ui_dz_single_hint()}</span>
          </div>
        </div>

        <div class="strip-section">
          <div class="strip-head">
            <span>{m.drift_ui_dz_per_release()}</span>
            <span>{m.drift_ui_dz_one_dot()}</span>
          </div>

          <div class="strip-chart">
            {#each [{ label: m.drift_ui_side_l(), dz: leftDz }, { label: m.drift_ui_side_r(), dz: rightDz }] as row (row.label)}
              <div class="strip-row">
                <span class="row-side">{row.label}</span>
                <div class="strip-track">
                  <span class="safe-band" style:inline-size="{barPos(row.dz)}%"></span>
                  <span class="thresh-line" style:inset-inline-start="33.33%"></span>
                  <span class="dz-line" style:inset-inline-start="{barPos(row.dz)}%">
                    <span class="dz-pill">{row.dz}%</span>
                  </span>
                </div>
              </div>
            {/each}
            <div class="scale-row">
              {#each SCALE_TICKS as tick (tick)}
                <span class:warn-tick={tick === '0.10'}>
                  {tick === '0.10' ? m.drift_ui_dz_threshold_label() : tick}
                </span>
              {/each}
            </div>
          </div>
        </div>

        <div class="verdict-line">
          <span class="verdict-icon" aria-hidden="true">i</span>
          <span>
            {m.drift_ui_dz_false_moves({ left: String(leftDz), right: String(rightDz) })}
          </span>
        </div>
      </article>

      <!-- Per-Release Sparkline History Card -->
      <article class="card cut history-card">
        <div class="card-head">
          <div class="head-title">
            <span class="head-icon" aria-hidden="true">▤</span>
            <div>
              <h2>{m.drift_ui_history_title()}</h2>
              <p class="sub-note">{m.drift_ui_history_sub()}</p>
            </div>
          </div>
          <span class="count-pill">{m.drift_ui_releases_count({ count: '0' })}</span>
        </div>

        <div class="history-rows">
          {#each [m.drift_ui_side_l(), m.drift_ui_side_r()] as side (side)}
            <div class="hist-row">
              <span class="row-side">{side}</span>
              <div class="hist-track" aria-hidden="true">
                <span class="hist-thresh"></span>
                <div class="hist-bars">
                  {#each HISTORY_SLOTS as slot (slot)}
                    <span class="hist-slot"></span>
                  {/each}
                </div>
              </div>
            </div>
          {/each}
        </div>
      </article>
    </div>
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
      color: var(--text-muted);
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

    .drift-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr);
      gap: 14px;
      align-items: start;
    }

    @media (max-width: 64em) {
      .drift-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: grid;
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
      background: var(--accent-soft);
      color: var(--accent-text);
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
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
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

    /* Grid-paper reticle hero */
    .visual-stage {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 0.95fr) minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      padding: 18px 14px;
      border: 1px solid var(--border-subtle);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(
          to right,
          color-mix(in oklab, var(--border) 28%, transparent) 1px,
          transparent 1px
        ),
        linear-gradient(
          to bottom,
          color-mix(in oklab, var(--border) 28%, transparent) 1px,
          transparent 1px
        );
      background-size: 20px 20px;
      user-select: none;
    }

    @media (max-width: 44em) {
      .visual-stage {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .center-pad {
        grid-column: 1 / -1;
        order: -1;
      }
    }

    .reticle-wrap {
      position: relative;
      display: grid;
      place-items: center;
    }

    .reticle {
      inline-size: min(100%, 190px);
      block-size: auto;
    }

    .ring-outer {
      fill: color-mix(in oklab, var(--surface) 80%, transparent);
      stroke: var(--border);
      stroke-width: 1.2;
      stroke-dasharray: 4 3;
    }

    .ring-inner {
      fill: none;
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .axis-line {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .dz-fill {
      fill: color-mix(in oklab, var(--good) 16%, transparent);
      stroke: var(--good);
      stroke-width: 1.5;
    }

    .center-ring {
      fill: none;
      stroke: var(--accent);
      stroke-width: 1.5;
    }

    .center-dot {
      fill: var(--accent);
    }

    .ring-text {
      font-family: var(--font-mono);
      font-size: 11px;
      fill: var(--text-muted);
    }

    .offset-tag {
      position: absolute;
      inset-block-start: 30%;
      inset-inline-end: 10%;
      padding: 2px 7px;
      background: var(--text);
      color: var(--bg);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
    }

    .center-pad {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .pad-mini {
      inline-size: min(100%, 175px);
    }

    .leader {
      flex: 1;
      border-block-start: 1px dashed var(--border);
      min-inline-size: 8px;
    }

    /* Dual stick columns */
    .sticks-split {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      padding-block: 4px;
    }

    @media (max-width: 44em) {
      .sticks-split {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .stick-col {
      display: grid;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--border-faint);
      background: var(--surface-raised);
    }

    .stick-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rest-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border: 1px solid color-mix(in oklab, var(--good) 35%, var(--border-subtle));
      background: color-mix(in oklab, var(--good) 10%, transparent);
      color: var(--good);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
    }

    .rest-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--good);
    }

    .metric-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0;
    }

    .metric-row dt {
      font-size: 11px;
      color: var(--text-muted);
    }

    .metric-row dd {
      margin: 2px 0 0;
      font-family: var(--font-mono);
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .metric-row dd.accent-val {
      color: var(--good);
    }

    .dz-control {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .dz-control input[type='range'] {
      accent-color: var(--good);
      inline-size: 100%;
    }

    .dz-val {
      font-family: var(--font-mono);
      font-size: 13px;
      color: var(--good);
      white-space: nowrap;
    }

    .dz-val small {
      color: var(--text-muted);
      font-size: 11px;
    }

    .coord-line {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .coord-line span {
      color: var(--good);
      font-weight: 600;
    }

    .legend-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      padding-block-start: 10px;
      border-block-start: 1px solid var(--border-subtle);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .legend-items {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 14px;
    }

    .legend-items span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .legend-items i {
      display: inline-block;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
    }

    .leg-ring {
      border: 1.5px solid var(--text-muted);
    }

    .leg-dot {
      background: var(--accent);
    }

    .leg-max {
      border: 1.5px solid var(--accent);
    }

    .leg-thresh {
      border: 1.5px dashed var(--warn);
    }

    /* RIGHT COLUMN */
    .right-col {
      display: grid;
      gap: 14px;
      min-inline-size: 0;
    }

    /* High-contrast dark instrument card (readable in both light and dark modes) */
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

    .rec-hero {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 10px 16px;
      padding-block: 6px 10px;
      border-block-end: 1px solid #1d2938;
    }

    .rec-main {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }

    .rec-label {
      font-size: 12px;
      color: #93a4b8;
    }

    .rec-big {
      font-family: var(--font-mono);
      font-size: 38px;
      font-weight: 700;
      line-height: 1;
      color: #34d399;
    }

    .rec-sides {
      display: grid;
      justify-items: end;
      gap: 4px;
    }

    .rec-pair {
      display: flex;
      gap: 12px;
      font-family: var(--font-mono);
      font-size: 12.5px;
      color: #93a4b8;
    }

    .rec-pair strong {
      color: #f3f7fc;
    }

    .rec-hint {
      font-size: 11px;
      color: #7d90a6;
    }

    .strip-section {
      display: grid;
      gap: 10px;
    }

    .strip-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: #93a4b8;
    }

    .strip-chart {
      display: grid;
      gap: 12px;
      padding-block-start: 14px;
    }

    .strip-row {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
    }

    .row-side {
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .dark-inst .row-side {
      color: #93a4b8;
    }

    .strip-track {
      position: relative;
      block-size: 42px;
      border-block-end: 1px solid #263547;
      background: rgba(255, 255, 255, 0.02);
    }

    .safe-band {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      background: rgba(52, 211, 153, 0.14);
    }

    .thresh-line {
      position: absolute;
      inset-block: 0;
      border-inline-start: 1px dashed #eab308;
    }

    .dz-line {
      position: absolute;
      inset-block: 0;
      border-inline-start: 2px solid #34d399;
    }

    .dz-pill {
      position: absolute;
      inset-block-start: -18px;
      inset-inline-start: 0;
      transform: translateX(-50%);
      padding: 1px 6px;
      background: #34d399;
      color: #062117;
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 700;
      white-space: nowrap;
    }

    .scale-row {
      display: flex;
      justify-content: space-between;
      padding-inline-start: 28px;
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: #7d90a6;
    }

    .warn-tick {
      color: #eab308;
      font-weight: 700;
    }

    .verdict-line {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-block-start: 10px;
      border-block-start: 1px solid #1d2938;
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

    /* Per-release history */
    .history-rows {
      display: grid;
      gap: 14px;
      padding-block: 4px;
    }

    .hist-row {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
    }

    .hist-track {
      position: relative;
      block-size: 36px;
      border-block-end: 1px solid var(--border-subtle);
      display: flex;
      align-items: flex-end;
    }

    .hist-thresh {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 30%;
      border-block-start: 1px dashed color-mix(in oklab, var(--warn) 65%, transparent);
    }

    .hist-bars {
      display: grid;
      grid-template-columns: repeat(40, minmax(0, 1fr));
      gap: 2px;
      inline-size: 100%;
      align-items: end;
    }

    .hist-slot {
      block-size: 3px;
      background: var(--border-subtle);
    }
  }
</style>
