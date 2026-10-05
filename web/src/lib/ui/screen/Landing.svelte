<!--
  The website's stage before any controller has come (docs/plan.md, The stage): what padbench is,
  in a heading and a line, the three steps that bring a pad onto the screen, and that the page is
  waiting for one, with why a controller may not show folded under it, and a link to Help's table
  of where a controller shows, which opens in a new tab. It stands over the empty pad's outline,
  and goes once a pad is shown. The app, whose players have chosen it already, keeps the plain
  prompt.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { WHERE_PADS_SHOW } from '$lib/help/entries';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';

  const STEPS = [
    [m.landing_step_connect, m.landing_step_connect_text],
    [m.landing_step_press, m.landing_step_press_text],
    [m.landing_step_read, m.landing_step_read_text]
  ] as const;

  /** Why a controller may not show, a line each. */
  const MISSING = [
    m.landing_missing_cable,
    m.landing_missing_bluetooth,
    m.landing_missing_mac,
    m.landing_missing_apps,
    m.landing_missing_browser
  ];
</script>

<section class="landing" aria-labelledby="landing-title" data-landing>
  <h2 id="landing-title" class="title">{m.landing_title()}</h2>
  <p class="lead">{m.landing_lead()}</p>
  <ol class="steps">
    {#each STEPS as [name, text], i (i)}
      <li class="cut">
        <span class="number" aria-hidden="true">{i + 1}</span>
        <strong>{name()}</strong>
        <span>{text()}</span>
      </li>
    {/each}
  </ol>
  <p class="waiting"><span class="lamp" aria-hidden="true"></span>{m.landing_waiting()}</p>
  <details class="missing" data-missing>
    <summary>{m.landing_missing()}</summary>
    <ul>
      {#each MISSING as reason (reason)}
        <li>{reason()}</li>
      {/each}
    </ul>
    <a href={resolve(localizeHref(WHERE_PADS_SHOW) as Pathname)} target="_blank" rel="noopener">
      {m.landing_missing_help()}
    </a>
  </details>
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

    /* The steps, side by side, each numbered in the accent. */
    .steps {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      inline-size: 100%;
      margin: 4px 0 0;
      padding: 0;
      list-style: none;
      text-align: start;
    }

    .steps li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto auto;
      align-content: start;
      column-gap: 10px;
      row-gap: 1px;
      padding-block: 10px;
      padding-inline: 12px;
      font-size: 13px;
      color: var(--text-muted);
    }

    .number {
      grid-row: span 2;
      display: grid;
      place-items: center;
      inline-size: 26px;
      block-size: 26px;
      border-radius: 50%;
      background: var(--accent-soft);
      color: var(--accent-text);
      font-size: 13px;
      font-weight: 750;
    }

    .steps strong {
      color: var(--text);
      font-size: 14px;
    }

    .waiting {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 2px 0 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--accent-text);
    }

    .lamp {
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--accent);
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

    /* Why a controller may not show, folded under the waiting line until asked for. */
    .missing {
      max-inline-size: 38rem;
      font-size: 13px;
      color: var(--text-muted);
      text-align: start;
    }

    .missing summary {
      inline-size: fit-content;
      margin-inline: auto;
      font-weight: 600;
      color: var(--accent-text);
      cursor: pointer;
    }

    .missing ul {
      display: grid;
      gap: 4px;
      margin: 8px 0 0;
      padding-inline-start: 1.2em;
    }

    .missing a {
      display: block;
      margin-block-start: 8px;
      padding-inline-start: 1.2em;
      font-weight: 600;
    }

    /* Narrow, the steps go one under another. */
    @media (max-width: 44.99em) {
      .steps {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
