<!--
  The website's stage before any controller has come (docs/plan.md, The stage): what padbench is,
  in a heading and a line, how to bring a pad onto the screen, in one line whose lamp says the page
  is waiting for one, and a link to Help's article on a controller that doesn't show, which opens in
  a new tab. It stands over the empty pad's outline, and goes once a pad is shown. The app, whose
  players have chosen it already, keeps the plain prompt.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED } from '$lib/help/entries';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
</script>

<section class="landing" aria-labelledby="landing-title" data-landing>
  <h2 id="landing-title" class="title">{m.landing_title()}</h2>
  <p class="lead">{m.landing_lead()}</p>
  <p class="connect"><span class="lamp" aria-hidden="true"></span>{m.landing_connect()}</p>
  <a
    class="missing"
    href={resolve(localizeHref(NOT_DETECTED) as Pathname)}
    target="_blank"
    rel="noopener"
    data-missing
  >
    {m.landing_missing()}
  </a>
</section>

<style>
  @layer components {
    .landing {
      display: grid;
      justify-items: center;
      gap: 12px;
      max-inline-size: 46rem;
      text-align: center;
    }

    .title {
      margin: 0;
      font-size: clamp(22px, 2.6vw, 30px);
      font-weight: 750;
      line-height: 1.15;
      letter-spacing: -0.01em;
      text-wrap: balance;
    }

    .lead {
      margin: 0;
      max-inline-size: 38rem;
      font-size: 15px;
      color: var(--text-muted);
      text-wrap: balance;
    }

    /* What to do, the lamp before it pulsing while the page waits for a pad. */
    .connect {
      margin: 8px 0 0;
      font-size: 15px;
      font-weight: 600;
      text-wrap: balance;
    }

    .lamp {
      display: inline-block;
      inline-size: 8px;
      block-size: 8px;
      margin-inline-end: 8px;
      border-radius: 50%;
      background: var(--accent);
      vertical-align: 0.1em;
      animation: listen 1.6s ease-in-out infinite;
    }

    @keyframes listen {
      50% {
        opacity: 0.25;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .lamp {
        animation: none;
      }
    }

    .missing {
      font-size: 13px;
      font-weight: 600;
    }
  }
</style>
