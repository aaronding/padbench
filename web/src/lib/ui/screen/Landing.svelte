<!--
  The disconnected state of PadBench's home page:
  - On the website (`:root:not([data-app])`): a clean H1 banner ("Online Gamepad & Controller
    Tester") over a 12-column interactive hardware workbench bento:
      * Left 7 cols: waiting LED, interactive controller preview switcher (Xbox | PS5 | Switch |
        Leverless), "+ Add a controller" (WebHID), real PadBench SVG drawing with click-to-highlight
        buttons, 3-step connect strip + "Not showing up?", and standby button checklist.
      * Right 5 cols (2x2): standby Sticks, Triggers & chatter, Polling rate (WebHID), and Motion
        & tests (WebHID) instrument cards.
  - Inside the desktop app (`:root[data-app]`): keeps the compact centered app empty state over the
    empty pad outline so the locked 100dvh window stays focused.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import Icon from '../Icon.svelte';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { inApp, intoHelp } from './window';
  import { laterParts, loadLater } from '../later.svelte';

  /** The empty pad snippet for the desktop app's compact empty state. */
  let {
    pad,
    paused = $bindable(false),
    ended = false,
    onreplay
  }: {
    pad: Snippet<[Snippet]>;
    paused?: boolean;
    ended?: boolean;
    onreplay?: () => void;
  } = $props();

  let app = $state(false);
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
      if (!autoCycle || hovering) return;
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
    const dir = ORDER.indexOf(kind) > ORDER.indexOf(preview) ? 1 : -1;
    transitionPreview(kind, dir);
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
    'dpad_right'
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
    {#if parts}
      <PadFrame layout="pad" skin="xbox-series"><parts.XboxPad skin="xbox-series" /></PadFrame>
    {:else}
      <PadFrame layout="pad"><Pad pad={PADS.xbox} labels="xbox" /></PadFrame>
    {/if}
  {:else if kind === 'playstation'}
    {#if parts}
      <PadFrame layout="pad" skin="dualsense"><parts.SonyPad skin="dualsense" /></PadFrame>
    {:else}
      <PadFrame layout="pad"><Pad pad={PADS.playstation} labels="playstation" /></PadFrame>
    {/if}
  {:else if parts}
    <PadFrame layout="pad" skin="switch-pro"><parts.NintendoPad skin="switch-pro" /></PadFrame>
  {:else}
    <PadFrame layout="pad"><Pad pad={PADS.nintendo} labels="nintendo" /></PadFrame>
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
      <h1 id="landing-title" class="page-h1">{m.site_home_h1()}</h1>
      <span class="platforms">{m.site_home_platforms()}</span>
    </div>

    <div class="bento">
      <!-- Left 7 cols: primary standby controller workbench -->
      <article
        class="wb-main cut"
        onmouseenter={() => (hovering = true)}
        onmouseleave={() => (hovering = false)}
        onfocusin={() => (hovering = true)}
        onfocusout={() => (hovering = false)}
      >
        <div class="wb-head">
          <div class="waiting-pill">
            <span class="lamp" aria-hidden="true"></span>
            <span class="wait-status">{m.wb_waiting()}</span>
            <span class="wait-hint">· {m.wb_waiting_hint()}</span>
          </div>
          <div class="wb-actions">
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
          <p class="preview-note">{m.wb_preview_note()}</p>
        </div>

        <ol class="steps">
          <li>
            <span class="step-idx">1</span>
            <div>
              <strong>{m.wb_step1_title()}</strong>
              <span>{m.wb_step1_body()}</span>
            </div>
          </li>
          <li>
            <span class="step-idx">2</span>
            <div>
              <strong>{m.wb_step2_title()}</strong>
              <span>{m.wb_step2_body()}</span>
            </div>
          </li>
          <li class="extra-step">
            <span class="step-idx">3</span>
            <div>
              <strong>{m.wb_step3_title()}</strong>
              <span>{m.wb_step3_body()}</span>
            </div>
          </li>
        </ol>

        <div class="btn-footer">
          <div class="btn-head">
            <span class="mono-label">{m.wb_buttons_head()}</span>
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

      <!-- Right 5 cols: 2x2 standby diagnostic instruments -->
      <div class="wb-side">
        <!-- Sticks standby -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.tile_sticks()}</h2>
            <span class="badge">{m.wb_standby()}</span>
          </div>
          <div class="circles" aria-hidden="true">
            {#each ['LS', 'RS'] as side (side)}
              <div class="circle-box">
                <svg viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="42" class="outer" />
                  <circle cx="50" cy="50" r="24" class="inner" />
                  <line x1="50" y1="8" x2="50" y2="92" class="cross" />
                  <line x1="8" y1="50" x2="92" y2="50" class="cross" />
                  <circle cx="50" cy="50" r="4" class="dot" />
                </svg>
                <span class="circle-label">{side}</span>
              </div>
            {/each}
          </div>
          <dl class="mini-stats">
            <div>
              <dt>{m.wb_card_drift()}</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>{m.wb_card_deadzone()}</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>{m.wb_card_edge()}</dt>
              <dd>—</dd>
            </div>
          </dl>
        </section>

        <!-- Triggers & chatter standby -->
        <section class="inst cut">
          <div class="inst-head">
            <h2>{m.wb_card_triggers()}</h2>
            <span class="badge">0–100%</span>
          </div>
          <div class="triggers" aria-hidden="true">
            {#each ['LT', 'RT'] as trig (trig)}
              <div class="trig-col">
                <div class="trig-top"><span>{trig}</span><span>—%</span></div>
                <div class="trig-bar">
                  <span class="trig-mark"></span>
                  <span class="trig-fill"></span>
                </div>
              </div>
            {/each}
          </div>
          <dl class="mini-stats two">
            <div>
              <dt>{m.wb_card_chatter()}</dt>
              <dd>0</dd>
            </div>
            <div>
              <dt>{m.wb_card_hold()}</dt>
              <dd>—</dd>
            </div>
          </dl>
        </section>

        <!-- Polling rate standby (WebHID violet) -->
        <section class="inst cut extra">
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
          <dl class="mini-stats">
            <div>
              <dt>{m.timing_median()}</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>{m.timing_jitter()}</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>{m.timing_longest()}</dt>
              <dd>—</dd>
            </div>
          </dl>
        </section>

        <!-- Motion & extras standby (WebHID violet) -->
        <section class="inst cut extra">
          <div class="inst-head">
            <h2>{m.wb_card_motion()}</h2>
            <span class="badge extra-badge">WebHID</span>
          </div>
          <div class="gyro-box" aria-hidden="true">
            <span class="gyro-caption">{m.wb_card_gyro_preview()}</span>
            <svg viewBox="0 0 200 32" preserveAspectRatio="none">
              <path d="M0 16 Q25 4 50 16 T100 16 T150 16 T200 16" class="wave-a" />
              <path d="M0 18 Q20 26 40 18 T80 18 T120 18 T160 18 T200 18" class="wave-b" />
            </svg>
          </div>
          <ul class="cap-chips">
            <li>{m.wb_chip_rumble()}</li>
            <li>{m.wb_chip_triggers()}</li>
            <li>{m.wb_chip_lights()}</li>
            <li class="accent-chip">{m.wb_chip_games()}</li>
          </ul>
        </section>
      </div>
    </div>
  </section>

  <!-- DESKTOP APP COMPACT EMPTY STATE (shown only in :root[data-app]) -->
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
      <span class="waiting"><span class="lamp" aria-hidden="true"></span>{m.landing_connect()}</span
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

    /* Website landing workbench bento — exact same 84rem / 20px gutter as TopBar & HomeContent. */
    .web-landing {
      display: grid;
      gap: 16px;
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

    .bento {
      display: grid;
      grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
      gap: 14px;
      align-items: stretch;
    }

    @media (max-width: 64em) {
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
      gap: 14px;
      min-inline-size: 0;
      padding: 16px 18px;
    }

    .wb-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding-block-end: 12px;
      border-block-end: 1px solid var(--border-subtle);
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

    .wb-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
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

    .pad-stage {
      display: grid;
      justify-items: center;
      gap: 6px;
      padding-block: 4px;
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

    /* Switch Pro's 600×440 viewBox reserves extra headroom above ZL/ZR for the live stage's
       status row; lift it by 16 SVG units (on top of the 8 units from centring 440 in 424) so all
       three pads share the same visual top/bottom balance. */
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

    .preview-note {
      margin: 0;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      text-align: center;
    }

    .steps {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    @media (max-width: 40em) {
      .steps {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .steps li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
      gap: 8px;
      padding: 9px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
      line-height: 1.35;
    }

    .step-idx {
      display: grid;
      place-items: center;
      inline-size: 20px;
      block-size: 20px;
      background: var(--accent-soft);
      color: var(--accent-text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
    }

    .extra-step .step-idx {
      background: var(--extra-soft);
      color: var(--extra-text);
    }

    .steps strong {
      display: block;
      color: var(--text);
      font-size: 12.5px;
    }

    .steps span:last-child {
      color: var(--text-muted);
    }

    .btn-footer {
      display: grid;
      gap: 8px;
      padding-block-start: 12px;
      border-block-start: 1px solid var(--border-subtle);
    }

    .btn-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .mono-label {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .btn-grid {
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 5px;
    }

    @media (max-width: 40em) {
      .btn-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    .btn-chip {
      --cut-control: 0px;
      display: inline-grid;
      place-items: center;
      block-size: 28px;
      min-block-size: 28px;
      padding-inline: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .btn-chip:hover {
      border-color: var(--border);
      color: var(--text);
    }

    .btn-chip.lit {
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 700;
    }

    /* Right 5 cols: 2x2 standby instrument cards */
    .wb-side {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      min-inline-size: 0;
    }

    @media (max-width: 38em) {
      .wb-side {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .inst {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      min-inline-size: 0;
      padding: 14px;
    }

    .inst.extra {
      --cut-fill: color-mix(in oklab, var(--surface), var(--extra-soft) 55%);
      --cut-line: color-mix(in oklab, var(--extra), var(--border-subtle) 60%);
      --cut-notch: var(--extra);
    }

    .inst-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .inst h2 {
      margin: 0;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--text);
    }

    .badge {
      padding: 2px 6px;
      border: 1px solid var(--border-subtle);
      font-family: var(--font-mono);
      font-size: 10.5px;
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
      padding-block: 2px;
    }

    .circle-box {
      display: grid;
      justify-items: center;
      gap: 4px;
    }

    .circle-box svg {
      inline-size: 84px;
      block-size: 84px;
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
      font-size: 11px;
      color: var(--text-muted);
    }

    /* Triggers standby bars */
    .triggers {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .trig-col {
      display: grid;
      gap: 5px;
    }

    .trig-top {
      display: flex;
      justify-content: space-between;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .trig-bar {
      position: relative;
      display: flex;
      align-items: flex-end;
      block-size: 74px;
      padding: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .trig-mark {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 28%;
      border-block-start: 1px dashed var(--border);
    }

    .trig-fill {
      inline-size: 100%;
      block-size: 6px;
      background: var(--accent-soft);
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
      block-size: 52px;
      border-block-end: 1px dashed var(--border);
    }

    .hist span {
      flex: 1;
      border: 1px solid var(--extra-line);
      border-block-end: 0;
      background: var(--extra-soft);
    }

    .hist span.peak {
      border-color: var(--extra);
    }

    /* Gyro standby */
    .gyro-box {
      display: grid;
      gap: 6px;
      padding: 8px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .gyro-caption {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-muted);
    }

    .gyro-box svg {
      display: block;
      inline-size: 100%;
      block-size: 32px;
    }

    .wave-a,
    .wave-b {
      fill: none;
      stroke-width: 1.5;
    }

    .wave-a {
      stroke: var(--accent);
    }

    .wave-b {
      stroke: var(--extra);
    }

    .cap-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .cap-chips li {
      padding: 2px 7px;
      border: 1px solid var(--border-subtle);
      color: var(--text-muted);
    }

    .cap-chips .accent-chip {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    /* Mini stat footers */
    .mini-stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px 12px;
      margin: 0;
      padding-block-start: 8px;
      border-block-start: 1px solid var(--border-subtle);
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .mini-stats.two {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .mini-stats > div {
      min-inline-size: 0;
    }

    .mini-stats dt {
      color: var(--text-muted);
      line-height: 1.3;
    }

    .mini-stats dd {
      margin: 2px 0 0;
      font-weight: 700;
      color: var(--text);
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
      font-size: 12.5px;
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
