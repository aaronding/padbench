<!--
  The stage before any controller has come (docs/plan.md, The stage), on the website and in the app
  alike: what padbench is, in a heading and a line, the heading's last words, "in your browser",
  left out in the app, by the mark static/mode.js puts on <html> before the first paint; the empty
  pad, which plays a short demo in padbench's own parts until a pad comes, as an arcade cabinet
  does while it waits for a player, three rounds and then a rest, marked as a demo and with a button
  that pauses it, or once it rests plays it again; and under it the one thing to do, in a line whose
  lamp says the page is waiting for a pad, blinking while the demo plays and lit while it stands
  still, with a link to Help's article on a controller that doesn't show, which opens in a new tab,
  or in the app in Help's window. It goes once a pad is shown.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { intoHelp } from './window';

  /** The empty pad, which the stage draws, with what this adds at its corner; `paused` stops its
   * demo, and the cards'; `ended` says it has played its rounds and rests, and `onreplay` plays
   * them over. */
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
  /** Whether the demo stands still, paused or played: its button plays it, and the lamp is lit. */
  const resting = $derived(paused || ended);

  // The headline's two halves, what padbench does and where, in the language's own order: the
  // whole headline, `landing_title`, says which comes first, as Chinese names the browser first.
  const browserFirst = m.landing_title().startsWith(m.landing_title_browser());
</script>

<!-- At the pad's corner, where motion is welcome, since with reduced motion the demo stands
     still: that it is a demo, and the button that pauses it. -->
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

<section class="landing" aria-labelledby="landing-title" data-landing>
  <div class="hero">
    <h2 id="landing-title" class="title">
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
    <span class="waiting"><span class="lamp" aria-hidden="true"></span>{m.landing_connect()}</span>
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
</section>

<style>
  @layer components {
    /* The heading and its line, the demo taking the height they and the prompt leave, and the
       prompt. */
    .landing {
      display: grid;
      grid-template-rows: auto minmax(0, 22rem) auto;
      align-content: center;
      justify-items: center;
      gap: 18px;
      inline-size: 100%;
      block-size: 100%;
      text-align: center;
    }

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
      /* Chinese and Japanese, which may break between any two characters, break only between the
         headline's two parts, as English does between its words. */
      word-break: keep-all;
    }

    /* The app's heading leaves "in your browser" out, whichever half a language says it in. */
    :global(:root[data-app]) .browser {
      display: none;
    }

    /* The headline's second half, from the accent to the violet; in the app, where a half stands
       alone, it is plain. */
    :global(:root:not([data-app])) .rest {
      background: linear-gradient(
        100deg,
        var(--headline-start),
        var(--headline-middle),
        var(--headline-end)
      );
      background-clip: text;
      color: transparent;
    }

    @media (forced-colors: active) {
      :global(:root:not([data-app])) .rest {
        color: CanvasText;
      }
    }

    .lead {
      margin: 0;
      font-size: 17px;
      color: var(--text-muted);
      text-wrap: balance;
    }

    /* The demo pad, as large as the row allows, up to its own size, with its tag and the pause
       button just past its top corner. */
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

    /* What to do, the lamp before it blinking while the page waits for a pad, as an arcade's
       "press start" stands under its demo. */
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

    /* A square lamp, an LED rather than a dot, with the glow of what is lit. While the demo plays
       it blinks as an LED does, on and then dim, in opacity alone, which the compositor runs
       without the main thread, where a ring of shadow would be repainted every frame; while the
       demo stands still, paused or played, and with reduced motion, it stays lit, so a page left
       waiting draws nothing for it (docs/plan.md, Performance). */
    .lamp {
      flex: none;
      inline-size: 8px;
      block-size: 8px;
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent-glow);
    }

    @media (prefers-reduced-motion: no-preference) {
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
      font-size: 13px;
      font-weight: 500;
      color: var(--text-muted);
      text-decoration-color: var(--border);
      text-underline-offset: 3px;
    }

    .missing:hover {
      color: var(--text);
    }

    /* On a phone the link goes under the line. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .title {
        font-size: 32px;
        line-height: 1.08;
      }

      :global(:where(:root[data-phone])) .lead {
        font-size: 15px;
      }

      :global(:where(:root[data-phone])) .landing {
        grid-template-rows: auto;
      }

      :global(:where(:root[data-phone])) .connect {
        flex-direction: column;
        font-size: 14.5px;
      }

      :global(:where(:root[data-phone])) .demo-bar {
        inset-inline-end: 0;
      }
    }

    /* On a phone held sideways, the first screen in two columns: the heading and its line over
       what to do, beside the demo pad; what the cards will show follows, under them. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .landing {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-rows: auto auto;
        grid-template-areas:
          'hero demo'
          'connect demo';
        align-content: center;
        justify-items: start;
        gap: 16px 24px;
        min-block-size: calc(100dvh - 40px - 16px);
        text-align: start;
      }

      :global(:where(:root[data-phone])) .hero {
        grid-area: hero;
        align-self: end;
        justify-items: start;
      }

      :global(:where(:root[data-phone])) .title {
        font-size: clamp(26px, 4.2vw, 36px);
      }

      :global(:where(:root[data-phone])) .lead {
        font-size: 15px;
      }

      :global(:where(:root[data-phone])) .demo {
        grid-area: demo;
        align-self: center;
      }

      :global(:where(:root[data-phone])) .connect {
        grid-area: connect;
        flex-direction: column;
        align-items: start;
        align-self: start;
        font-size: 14.5px;
      }

      :global(:where(:root[data-phone])) .demo-bar {
        inset-inline-end: 0;
      }
    }
  }
</style>
