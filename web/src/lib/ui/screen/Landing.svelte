<!--
  The disconnected state of PadBench's home page:
  - On the website (`:root:not([data-app])`):
      1. H1 banner ("Online Gamepad & Controller Tester")
      2. Standalone full-width control bar (`.sub-bar`) matching `/polling-rate-test` and the
         connected home workbench: blinking `WAITING FOR CONTROLLER` status on the left, interactive
         controller preview switcher (`Xbox | PS5 | Switch`) on the right.
      3. Locked 1fr : 1fr workbench bento (`Left Stage Card + Right 2×2`):
           * Left card: interactive PadBench SVG drawing (auto-carousel across Xbox, PS5 and Switch),
             single-line connect prompt + "Not showing up?", and 2-row standby Buttons grid.
           * Right 2×2: standby Sticks, Triggers, Polling rate, and Vibrate instrument cards — the
             exact four slots that stay live once any controller connects.
  - Inside the desktop app (`:root[data-app]`): keeps the compact centered app empty state over the
    empty pad outline so the locked 100dvh window stays focused.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { TRIGGER_PRESS, TRIGGER_RELEASE } from '$lib/input/contract';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import Icon from '../Icon.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import XboxSeriesPreview from '../pad/XboxSeriesPreview.svelte';
  import { inApp, intoHelp } from './window';
  import { laterParts, loadLater } from '../later.svelte';

  /** The empty pad snippet for the desktop app's compact empty state. */
  let {
    pad,
    paused = $bindable(false),
    ended = false,
    homeHeading = true,
    onreplay
  }: {
    pad: Snippet<[Snippet]>;
    paused?: boolean;
    ended?: boolean;
    homeHeading?: boolean;
    onreplay?: () => void;
  } = $props();

  let app = $state(inApp());
  const parts = $derived(laterParts());
  onMount(() => {
    app = inApp();
    if (!app && !parts) void loadLater();
  });

  type PreviewKind = 'xbox' | 'playstation' | 'nintendo';
  const ORDER: readonly PreviewKind[] = ['xbox', 'playstation', 'nintendo'];
  let preview = $state<PreviewKind>('xbox');
  let leaving = $state<PreviewKind | undefined>();
  let slideDir = $state<1 | -1>(1);
  let slideSeq = $state(0);
  let slideTimer: ReturnType<typeof setTimeout> | undefined;
  let autoCycle = $state(true);
  let hovering = $state(false);
  let flashed = $state<string | undefined>();
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (preview !== 'xbox' && !parts) void loadLater();
  });

  function transitionPreview(next: PreviewKind, dir: 1 | -1): void {
    if (next === preview) return;
    clearTimeout(slideTimer);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      leaving = undefined;
      preview = next;
      return;
    }
    leaving = preview;
    slideDir = dir;
    slideSeq++;
    preview = next;
    slideTimer = setTimeout(() => {
      leaving = undefined;
    }, 360);
  }

  // Auto-carousel across Xbox, PS5 and Switch every 4s unless reduced motion is set, the user is
  // hovering/focused inside the workbench, or the user manually selected a controller or button.
  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      if (!autoCycle || hovering || !parts) return;
      const next = ORDER[(ORDER.indexOf(preview) + 1) % ORDER.length];
      transitionPreview(next, 1);
    }, 4000);
    return () => {
      clearInterval(timer);
      clearTimeout(slideTimer);
      clearTimeout(flashTimer);
    };
  });

  function choosePreview(kind: PreviewKind): void {
    autoCycle = false;
    if (kind === preview) return;
    const apply = () => {
      if (kind === preview) return;
      const dir = ORDER.indexOf(kind) > ORDER.indexOf(preview) ? 1 : -1;
      transitionPreview(kind, dir);
    };
    if (kind !== 'xbox' && !parts) {
      void loadLater().then(apply);
      return;
    }
    apply();
  }

  const PREVIEWS: readonly { id: PreviewKind; label: () => string }[] = [
    { id: 'xbox', label: m.wb_preview_xbox },
    { id: 'playstation', label: m.wb_preview_ps5 },
    { id: 'nintendo', label: m.wb_preview_switch }
  ];

  const PREVIEW_CONTROLS = [
    'south',
    'east',
    'west',
    'north',
    'left_shoulder',
    'right_shoulder',
    'left_trigger',
    'right_trigger',
    'back',
    'start',
    'left_stick',
    'right_stick',
    'dpad_up',
    'dpad_down',
    'dpad_left',
    'dpad_right',
    'guide'
  ] as const;

  const previewLabels = $derived(preview);
  const buttons = $derived(
    PREVIEW_CONTROLS.map((id) => ({
      id,
      text: deviceLabel(
        id === 'left_trigger' || id === 'right_trigger'
          ? { id, raw: '', min: 0, max: 1, center: 0, inverted: false }
          : { id },
        { labels: previewLabels }
      )
    }))
  );

  const previewTriggers = $derived(
    (['left_trigger', 'right_trigger'] as const).map((id) => ({
      id,
      text: deviceLabel(
        { id, raw: '', min: 0, max: 1, center: 0, inverted: false },
        { labels: previewLabels }
      )
    }))
  );

  const previewSticks = $derived(
    (['left_stick', 'right_stick'] as const).map((id) => ({
      id,
      text: deviceLabel({ id }, { labels: previewLabels })
    }))
  );

  let padBox = $state<HTMLElement>();
  function flashControl(control: string): void {
    autoCycle = false;
    flashed = control;
    clearTimeout(flashTimer);
    if (padBox) {
      for (const el of padBox.querySelectorAll('.pressed')) el.classList.remove('pressed');
      const target = padBox.querySelector(
        `.preview-pad[data-active] [data-control="${CSS.escape(control)}"]`
      );
      target?.classList.add('pressed');
      flashTimer = setTimeout(() => {
        target?.classList.remove('pressed');
        if (flashed === control) flashed = undefined;
      }, 450);
    }
  }

  const BARS = [14, 20, 34, 68, 98, 56, 26, 16, 11];
  const resting = $derived(paused || ended);
  const browserFirst = m.landing_title().startsWith(m.landing_title_browser());
</script>

{#snippet renderPreview(kind: PreviewKind)}
  {#if kind === 'xbox'}
    <PadFrame layout="pad" skin="xbox-series"><XboxSeriesPreview /></PadFrame>
  {:else if kind === 'playstation' && parts}
    <PadFrame layout="pad" skin="dualsense"><parts.SonyPad skin="dualsense" /></PadFrame>
  {:else if parts}
    <PadFrame layout="pad" skin="switch-pro"><parts.NintendoPad skin="switch-pro" /></PadFrame>
  {:else}
    <PadFrame layout="pad" skin="xbox-series"><XboxSeriesPreview /></PadFrame>
  {/if}
{/snippet}

<!-- Desktop app demo bar (hidden on website). -->
{#snippet demoBar()}
  <div class="demo-bar">
    <span class="tag" aria-hidden="true">{m.landing_demo()}</span>
    <button
      type="button"
      class="icon-button pause"
      aria-label={resting ? m.landing_demo_play() : m.landing_demo_pause()}
      title={resting ? m.landing_demo_play() : m.landing_demo_pause()}
      onclick={() => (ended ? onreplay?.() : (paused = !paused))}
    >
      <Icon name={resting ? 'play' : 'pause'} />
    </button>
  </div>
{/snippet}

<!-- WEBSITE DISCONNECTED WORKBENCH BENTO + DESKTOP APP COMPACT EMPTY STATE -->
<div class="landing-wrap" data-landing>
  <section class="web-landing" aria-labelledby="landing-title">
    <div class="banner">
      {#if homeHeading}
        <h1 id="landing-title" class="page-h1">{m.site_home_h1()}</h1>
      {:else}
        <p id="landing-title" class="page-h1">{m.site_home_h1()}</p>
      {/if}
      <span class="platforms">{m.site_home_platforms()}</span>
    </div>

    <!-- Standalone full-width control bar matching connected / and /polling-rate-test -->
    <div class="sub-bar">
      <div class="sub-left">
        <div class="waiting-pill">
          <span class="lamp" aria-hidden="true"></span>
          <span class="wait-status">{m.wb_waiting()}</span>
          <span class="wait-hint">· {m.wb_waiting_hint()}</span>
        </div>
      </div>
      <div class="sub-right">
        <div class="skin-switch" role="group" aria-label={m.wb_preview_label()}>
          {#each PREVIEWS as item (item.id)}
            <button
              type="button"
              class="skin-btn"
              aria-pressed={preview === item.id}
              onclick={() => choosePreview(item.id)}
            >
              {item.label()}
            </button>
          {/each}
        </div>
      </div>
    </div>

    <div class="bento">
      <!-- Left 50%: primary standby controller stage + 2-row buttons -->
      <article
        class="wb-main cut cut-double"
        onmouseenter={() => (hovering = true)}
        onmouseleave={() => (hovering = false)}
        onfocusin={() => (hovering = true)}
        onfocusout={() => (hovering = false)}
      >
        <div class="pad-stage" data-empty-pad={app ? undefined : ''} bind:this={padBox}>
          <div class="pad-carousel" style:--slide-dir={slideDir}>
            {#if leaving}
              {#key `out-${slideSeq}`}
                <div class="preview-pad leaving" aria-hidden="true">
                  <div class="pad-slot">{@render renderPreview(leaving)}</div>
                </div>
              {/key}
            {/if}
            {#key slideSeq}
              <div class="preview-pad" class:entering={slideSeq > 0} data-active>
                <div class="pad-slot">{@render renderPreview(preview)}</div>
              </div>
            {/key}
          </div>
          <p class="connect-hint">
            <span>{m.wb_connect_prompt()}</span>
            <span class="sep" aria-hidden="true">·</span>
            <a
              class="missing"
              href={resolve(localizeHref(NOT_DETECTED) as Pathname)}
              target="_blank"
              rel="noopener"
              onclick={intoHelp}
              data-missing
            >
              {m.landing_missing()}
            </a>
          </p>
        </div>

        <div class="btn-footer">
          <div class="btn-head">
            <span class="mono-label">{m.tile_buttons()}</span>
          </div>
          <div class="btn-grid">
            {#each buttons as btn (btn.id)}
              <button
                type="button"
                class="btn-chip"
                class:lit={flashed === btn.id}
                aria-label={`${m.wb_preview_label()}: ${btn.text}`}
                title={btn.text}
                onclick={() => flashControl(btn.id)}
              >
                <ControlLabel id={btn.id} text={btn.text} labels={previewLabels} />
              </button>
            {/each}
          </div>
        </div>
      </article>

      <!-- Right 50%: locked 2x2 standby diagnostic instruments (Sticks, Triggers, Polling rate, Vibrate) -->
      <div class="wb-side">
        <!-- Slot 1: Sticks -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.tile_sticks()}</h2>
            <span class="badge">{m.wb_standby()}</span>
          </div>
          <div class="circles" aria-hidden="true">
            {#each previewSticks as stick (stick.id)}
              <div class="circle-box">
                <svg viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="42" class="outer" />
                  <circle cx="50" cy="50" r="24" class="inner" />
                  <line x1="50" y1="8" x2="50" y2="92" class="cross" />
                  <line x1="8" y1="50" x2="92" y2="50" class="cross" />
                  <circle cx="50" cy="50" r="4" class="dot" />
                </svg>
                <span class="circle-label">{stick.text}</span>
              </div>
            {/each}
          </div>
          <table class="standby-table" aria-hidden="true">
            <tbody>
              <tr>
                <td class="left">—</td>
                <th>{m.stick_drift()}</th>
                <td class="right">—</td>
              </tr>
              <tr>
                <td class="left">—</td>
                <th>{m.sticks_error_short()}</th>
                <td class="right">—</td>
              </tr>
              <tr>
                <td class="left">—</td>
                <th>{m.stick_edge()}</th>
                <td class="right">—</td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Slot 2: Triggers -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.tile_triggers()}</h2>
            <span class="badge">{preview === 'nintendo' ? '0 / 1' : '0–100%'}</span>
          </div>
          <div
            class="triggers"
            aria-hidden="true"
            style:--release={TRIGGER_RELEASE}
            style:--press={TRIGGER_PRESS}
          >
            {#each previewTriggers as trig (trig.id)}
              <div class="trig-col">
                <div class="trig-top">
                  <span class="trig-name">
                    <ControlLabel id={trig.id} text={trig.text} labels={previewLabels} />
                  </span>
                  <span>—%</span>
                </div>
                <div class="trig-gauge" class:right={trig.id === 'right_trigger'}>
                  <div class="trig-scale">
                    <span>100</span>
                    <span>50</span>
                    <span>0</span>
                  </div>
                  <span class="trig-ladder"></span>
                  <div class="trig-bar">
                    <span class="trig-mark release"></span>
                    <span class="trig-mark press"></span>
                  </div>
                </div>
              </div>
            {/each}
          </div>
          <table class="standby-table" aria-hidden="true">
            <tbody>
              <tr>
                <td class="left">—</td>
                <th>{m.triggers_peak()}</th>
                <td class="right">—</td>
              </tr>
              <tr>
                <td class="left">—</td>
                <th>{m.triggers_rest()}</th>
                <td class="right">—</td>
              </tr>
              <tr>
                <td class="left">—</td>
                <th>{m.triggers_state()}</th>
                <td class="right">—</td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Slot 3: Polling rate -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.tile_rate()}</h2>
            <span class="badge extra-badge">WebHID</span>
          </div>
          <div class="rate-preview">
            <div class="rate-top">
              <span class="rate-big">— <small>Hz</small></span>
              <span class="rate-sub">{m.wb_card_histogram()}</span>
            </div>
            <div class="hist" aria-hidden="true">
              {#each BARS as h, idx (idx)}
                <span style:block-size="{h}%" class:peak={h > 60}></span>
              {/each}
            </div>
          </div>
          <p class="inst-note">{m.rate_api_capped_note()}</p>
        </section>

        <!-- Slot 4: Vibrate -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.vibrate()}</h2>
            <span class="badge">{m.wb_standby()}</span>
          </div>
          <div class="motors-preview" aria-hidden="true">
            {#each [{ label: m.motors_left(), heavy: true }, { label: m.motors_right(), heavy: false }] as motor (motor.label)}
              <div class="motor-box">
                <svg class="motor-rotor" viewBox="0 0 64 64">
                  <circle class="m-ticks" cx="32" cy="32" r="26" />
                  <circle class="m-ring" cx="32" cy="32" r="20" />
                  {#if motor.heavy}
                    <path class="m-weight" d="M18 32a14 14 0 0 1 28 0Z" />
                  {:else}
                    <path class="m-weight" d="M22 32a10 10 0 0 1 20 0Z" />
                  {/if}
                  <circle class="m-hub" cx="32" cy="32" r="2.8" />
                </svg>
                <span class="motor-label">{motor.label}</span>
              </div>
            {/each}
          </div>
          <div class="strength-preview" aria-hidden="true">
            <span>{m.motors_strength()}</span>
            <span class="strength-bar"><i></i></span>
            <span class="mono-num">50%</span>
          </div>
        </section>
      </div>
    </div>
  </section>

  <!-- DESKTOP APP COMPACT EMPTY STATE (rendered only in the desktop app, :root[data-app]) -->
  {#if app}
    <section class="app-landing" aria-labelledby="app-landing-title">
      <div class="hero">
        <h2 id="app-landing-title" class="title">
          {#if browserFirst}
            <span class="browser">{m.landing_title_browser()}</span>
            <span class="rest">{m.landing_title_test()}</span>
          {:else}
            <span>{m.landing_title_test()}</span>
            <span class="rest browser">{m.landing_title_browser()}</span>
          {/if}
        </h2>
        <p class="lead">{m.landing_lead()}</p>
      </div>
      <div class="demo">{@render pad(demoBar)}</div>
      <p class="connect" class:resting>
        <span class="waiting"
          ><span class="lamp" aria-hidden="true"></span>{m.landing_connect()}</span
        >
        <a
          class="missing"
          href={resolve(localizeHref(NOT_DETECTED) as Pathname)}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
        >
          {m.landing_missing()}
        </a>
      </p>
    </section>
  {/if}
</div>

<style>
  @layer components {
    .landing-wrap {
      inline-size: 100%;
    }

    :global(:root[data-app]) .landing-wrap {
      block-size: 100%;
    }

    /* Website vs. desktop app split before first paint. */
    .app-landing {
      display: none;
    }

    :global(:root[data-app]) .web-landing {
      display: none;
    }

    :global(:root[data-app]) .app-landing {
      display: grid;
      grid-template-rows: auto minmax(0, 22rem) auto;
      align-content: center;
      justify-items: center;
      gap: 18px;
      inline-size: 100%;
      block-size: 100%;
      text-align: center;
    }

    /* Website landing workbench bento — exact same 84rem / 20px gutter as TopBar, connected Stage & HomeContent. */
    .web-landing {
      display: grid;
      gap: 14px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 8px 4px;
      padding-inline: 20px;
    }

    .banner {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px 16px;
    }

    .page-h1 {
      margin: 0;
      font-size: clamp(22px, 2.4vw, 30px);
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

    /* Standalone full-width control bar matching /polling-rate-test and connected / */
    .sub-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      min-block-size: 46px;
      padding-block: 7px;
      padding-inline: 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      min-inline-size: 0;
    }

    .sub-left {
      display: flex;
      flex: 1;
      align-items: center;
      min-inline-size: 0;
    }

    .sub-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .waiting-pill {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }

    .wait-status {
      font-family: var(--font-mono);
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent-text);
    }

    .wait-hint {
      color: var(--text-muted);
    }

    .skin-switch {
      display: inline-flex;
      gap: 4px;
    }

    .skin-btn {
      --cut-control: 0px;
      min-block-size: 28px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 550;
    }

    .skin-btn:hover {
      background: var(--accent-soft);
      color: var(--text);
    }

    .skin-btn[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 700;
    }

    /* Exact 1fr : 1fr two-column split matching connected .pv-shell */
    .bento {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      align-items: stretch;
    }

    @media (max-width: 63.99em) {
      .bento {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .wb-main {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-inline-size: 0;
    }

    .pad-stage {
      flex: 1;
      display: grid;
      align-content: center;
      justify-items: center;
      gap: 10px;
      padding-block: 14px 10px;
      padding-inline: 16px;
      user-select: none;
    }

    .pad-carousel {
      display: grid;
      inline-size: 100%;
      overflow: hidden;
    }

    /* Persistent grid sizer so WebKit's interleaved container-query layout pass never transiently
       collapses .pad-carousel to 0 height (which clamps scrollY upward near the page bottom) when
       {#key slideSeq} mounts a new .pad-frame container root every 4s. */
    .pad-carousel::before {
      content: '';
      grid-area: 1 / 1;
      justify-self: center;
      inline-size: min(100%, 27rem);
      aspect-ratio: 600 / 424;
      pointer-events: none;
    }

    .preview-pad {
      grid-area: 1 / 1;
      display: flex;
      justify-content: center;
      inline-size: 100%;
      min-inline-size: 0;
    }

    /* Fixed 600:424 slot with an absolutely positioned drawing frame, so switching between
       Xbox Series (600×424), DualSense (600×424) and Switch Pro (600×440) never shifts height. */
    .pad-slot {
      position: relative;
      inline-size: min(100%, 27rem);
      aspect-ratio: 600 / 424;
      overflow: hidden;
    }

    .pad-slot :global(.pad-frame) {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 50%;
      transform: translateY(-50%);
    }

    .pad-slot :global(.pad-drawing[data-skin='switch-pro']) {
      transform: translateY(-3.64%);
    }

    @media (prefers-reduced-motion: no-preference) {
      .preview-pad.entering {
        animation: pad-slide-in 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }

      .preview-pad.leaving {
        pointer-events: none;
        animation: pad-slide-out 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .preview-pad.leaving {
        display: none;
      }
    }

    @keyframes pad-slide-in {
      from {
        opacity: 0;
        transform: translateX(calc(var(--slide-dir, 1) * 100%));
      }

      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    @keyframes pad-slide-out {
      from {
        opacity: 1;
        transform: translateX(0);
      }

      to {
        opacity: 0;
        transform: translateX(calc(var(--slide-dir, 1) * -100%));
      }
    }

    .connect-hint {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px 8px;
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      text-align: center;
    }

    .sep {
      opacity: 0.6;
    }

    .btn-footer {
      display: grid;
      gap: 6px;
      padding-block: 8px 10px;
      padding-inline: 12px;
      border-block-start: 1px solid var(--border-subtle);
    }

    .btn-head {
      display: flex;
      align-items: center;
      min-block-size: 24px;
    }

    .mono-label {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* 9-column 2-row grid matching connected .pv-buttons 17-button layout */
    .btn-grid {
      display: grid;
      grid-template-columns: repeat(9, minmax(0, 1fr));
      gap: 4px;
    }

    @media (max-width: 40em) {
      .btn-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr));
      }
    }

    .btn-chip {
      --cut-control: 0px;
      display: inline-grid;
      place-items: center;
      block-size: 2.125rem;
      min-block-size: 2.125rem;
      padding-inline: 4px;
      border: 1px dashed var(--border);
      background: transparent;
      color: var(--text-muted);
      font-size: 12px;
      font-weight: 650;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .btn-chip:hover {
      border-style: solid;
      border-color: var(--border);
      color: var(--text);
    }

    .btn-chip.lit {
      border-style: solid;
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 700;
    }

    /* Right 50%: locked 2x2 standby instrument cards matching .pv-diag */
    .wb-side {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: 1fr;
      gap: 12px;
      min-inline-size: 0;
    }

    @media (max-width: 38em) {
      .wb-side {
        grid-template-columns: minmax(0, 1fr);
        grid-auto-rows: auto;
      }
    }

    .inst {
      --c: 12px;
      --notch-extra: 0.75px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .inst-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-block-size: 24px;
    }

    .inst h2 {
      margin: 0;
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .badge {
      padding-block: 2px;
      padding-inline: 6px;
      border: 1px solid var(--border-subtle);
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .extra-badge {
      border-color: var(--extra-line);
      background: var(--extra-soft);
      color: var(--extra-text);
    }

    /* Sticks circles */
    .circles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      justify-items: center;
      direction: ltr;
    }

    .circle-box {
      display: grid;
      justify-items: center;
      gap: 3px;
    }

    .circle-box svg {
      inline-size: 5rem;
      block-size: 5rem;
    }

    .outer {
      fill: none;
      stroke: var(--border);
      stroke-width: 1.4;
      stroke-dasharray: 4 3;
    }

    .inner,
    .cross {
      fill: none;
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .dot {
      fill: var(--accent);
    }

    .circle-label {
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: var(--text-muted);
    }

    /* Centered telemetry table matching SticksFrame & TriggersCard */
    .standby-table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 12px;
      line-height: 1.35;
      direction: ltr;
    }

    .standby-table th,
    .standby-table td {
      padding-block: 1px;
      padding-inline: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .standby-table th {
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 650;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--text-muted);
      text-align: center;
    }

    .standby-table td {
      font-family: var(--font-mono);
      color: var(--text-muted);
    }

    .standby-table td.left {
      text-align: end;
    }

    .standby-table td.right {
      text-align: start;
    }

    /* Triggers standby bars matching TriggersCard: slim, tall vertical travel gauges */
    .triggers {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      justify-items: center;
      gap: 10px;
      direction: ltr;
    }

    .trig-col {
      display: grid;
      justify-items: center;
      gap: 5px;
    }

    .trig-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      inline-size: 100%;
      min-inline-size: 4.35rem;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .trig-name {
      font-weight: 700;
      color: var(--text);
    }

    .trig-gauge {
      display: flex;
      align-items: stretch;
      gap: 4px;
      direction: ltr;
    }

    .trig-gauge.right {
      flex-direction: row-reverse;
    }

    .trig-gauge.right .trig-scale {
      align-items: flex-start;
    }

    .trig-scale {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-end;
      block-size: 5.75rem;
      font-family: var(--font-mono);
      font-size: 9.5px;
      line-height: 1;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .trig-ladder {
      inline-size: 8px;
      block-size: 5.75rem;
      background: repeating-linear-gradient(
        to bottom,
        color-mix(in oklab, var(--border) 72%, transparent) 0 1.5px,
        transparent 1.5px 3px
      );
    }

    .trig-bar {
      position: relative;
      inline-size: 2rem;
      block-size: 5.75rem;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    .trig-mark {
      position: absolute;
      inset-inline: 0;
      border-block-start: 1px solid var(--border);
    }

    .trig-mark.release {
      inset-block-end: calc(var(--release, 0.1) * 100%);
      border-block-start-style: dashed;
    }

    .trig-mark.press {
      inset-block-end: calc(var(--press, 0.25) * 100%);
      border-block-start-color: color-mix(in oklab, var(--text-muted) 55%, transparent);
    }

    /* Polling rate standby */
    .rate-preview {
      display: grid;
      gap: 8px;
    }

    .rate-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .rate-big {
      font-family: var(--font-mono);
      font-size: 22px;
      font-weight: 700;
      color: var(--text);
    }

    .rate-big small {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-muted);
    }

    .rate-sub {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-muted);
    }

    .hist {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      block-size: 44px;
      border-block-end: 1px dashed var(--border);
    }

    .hist span {
      flex: 1;
      border: 1px solid var(--border-subtle);
      border-block-end: 0;
      background: var(--accent-soft);
    }

    .hist span.peak {
      border-color: var(--accent);
    }

    .inst-note {
      margin: 0;
      padding-block-start: 6px;
      border-block-start: 1px solid var(--border-faint);
      font-size: 11px;
      line-height: 1.3;
      color: var(--text-muted);
    }

    /* Vibrate standby matching MotorTest */
    .motors-preview {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .motor-box {
      display: grid;
      justify-items: center;
      gap: 4px;
      padding-block: 6px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--bg);
    }

    .motor-rotor {
      inline-size: 2.5rem;
      block-size: 2.5rem;
    }

    .m-ticks {
      fill: none;
      stroke: var(--border-subtle);
      stroke-width: 1;
      stroke-dasharray: 2 3;
    }

    .m-ring {
      fill: none;
      stroke: var(--border);
      stroke-width: 1.25;
    }

    .m-weight {
      fill: color-mix(in oklab, var(--text-muted) 26%, transparent);
    }

    .m-hub {
      fill: var(--text-muted);
    }

    .motor-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .strength-preview {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      padding-block-start: 6px;
      border-block-start: 1px solid var(--border-faint);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .strength-bar {
      position: relative;
      block-size: 4px;
      background: var(--border-subtle);
    }

    .strength-bar i {
      display: block;
      inline-size: 50%;
      block-size: 100%;
      background: var(--accent);
    }

    .mono-num {
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .lamp {
      flex: none;
      inline-size: 8px;
      block-size: 8px;
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent-glow);
    }

    @media (prefers-reduced-motion: no-preference) {
      .waiting-pill .lamp,
      .connect:not(.resting) .lamp {
        animation: listen 1.2s step-end infinite;
      }
    }

    @keyframes listen {
      50% {
        opacity: 0.3;
      }
    }

    .missing {
      font-size: 12px;
      font-weight: 550;
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .missing:hover {
      color: var(--text);
    }

    /* Desktop app landing styles (preserved) */
    .hero {
      display: grid;
      justify-items: center;
      gap: 10px;
    }

    .title {
      margin: 0;
      font-size: clamp(30px, 3.4vw, 48px);
      font-weight: 700;
      line-height: 1.06;
      letter-spacing: -0.03em;
      text-wrap: balance;
      word-break: keep-all;
    }

    :global(:root[data-app]) .browser {
      display: none;
    }

    .lead {
      margin: 0;
      font-size: 17px;
      color: var(--text-muted);
      text-wrap: balance;
    }

    .demo {
      display: grid;
      grid-template-rows: minmax(0, 1fr);
      inline-size: 100%;
      min-block-size: 0;
    }

    .demo-bar {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: -8%;
      display: none;
      align-items: center;
      gap: 4px;
    }

    @media (prefers-reduced-motion: no-preference) {
      .demo-bar {
        display: inline-flex;
      }
    }

    .tag {
      padding: 3px 6px;
      border: 1px solid color-mix(in oklab, var(--accent), transparent 40%);
      background: var(--accent-soft);
      color: var(--accent-text);
      font: 600 10px/1 var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }

    .pause {
      color: var(--text-muted);
    }

    .connect {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 18px;
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }

    .waiting {
      display: inline-flex;
      align-items: center;
      gap: 11px;
    }
  }
</style>
