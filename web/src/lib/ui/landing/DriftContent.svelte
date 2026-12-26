<!--
  Below-the-fold guide and FAQ for /stick-drift-test: focused on accurate release-based drift
  testing, diagnosing the four common off-center release patterns (with theme-aware inline SVG
  mini-reticles), comparing potentiometer / Hall Effect / TMR stick sensors, and drift FAQs.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { intoHelp } from '../screen/window';
  import { DRIFT_FAQS } from './drift-faqs';

  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  const STEPS = [
    { num: '01', text: m.drift_how_1 },
    { num: '02', text: m.drift_how_2 },
    { num: '03', text: m.drift_how_3 },
    { num: '04', text: m.drift_how_4 }
  ] as const;

  const PATTERNS = [
    {
      num: '01',
      title: m.drift_pattern_1_t,
      body: m.drift_pattern_1_b,
      // Tight cluster off-center in one spot.
      dots: [
        [63, 44, true],
        [65, 42, true],
        [62, 46, true],
        [66, 45, true],
        [64, 43, true]
      ] as const
    },
    {
      num: '02',
      title: m.drift_pattern_2_t,
      body: m.drift_pattern_2_b,
      // Spread to one side with visible scatter.
      dots: [
        [58, 43, false],
        [66, 38, true],
        [61, 51, false],
        [72, 45, true],
        [68, 54, true],
        [64, 46, true]
      ] as const
    },
    {
      num: '03',
      title: m.drift_pattern_3_t,
      body: m.drift_pattern_3_b,
      // Scattered loosely around center in multiple directions.
      dots: [
        [36, 39, true],
        [62, 37, true],
        [64, 60, true],
        [38, 62, true],
        [52, 35, true],
        [45, 58, false]
      ] as const
    },
    {
      num: '04',
      title: m.drift_pattern_4_t,
      body: m.drift_pattern_4_b,
      // Mostly centered with rare far outlier(s).
      dots: [
        [49, 50, false],
        [51, 49, false],
        [50, 51, false],
        [48, 49, false],
        [76, 34, true],
        [78, 36, true]
      ] as const
    }
  ] as const;

  const SENSORS = [
    { title: m.seo_sensor_1_t, tag: m.seo_sensor_1_tag, body: m.seo_sensor_1_b, tone: 'muted' },
    { title: m.seo_sensor_2_t, tag: m.seo_sensor_2_tag, body: m.seo_sensor_2_b, tone: 'accent' },
    { title: m.seo_sensor_3_t, tag: m.seo_sensor_3_tag, body: m.seo_sensor_3_b, tone: 'extra' }
  ] as const;
</script>

<div class="editorial" data-seo-content>
  <section class="two-col" aria-labelledby="drift-how-h2">
    <article class="card cut large-card">
      <h2 id="drift-how-h2">{m.drift_how_h2()}</h2>
      <ol class="steps">
        {#each STEPS as step (step.num)}
          <li>
            <span class="num">{step.num}</span>
            <span>{step.text()}</span>
          </li>
        {/each}
      </ol>
      <div class="card-links">
        <a
          class="card-link"
          href={href('/help/sticks')}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
        >
          {m.drift_guide_link()} →
        </a>
        <a class="card-link" href={href('/')}>
          {m.drift_circularity_link()} →
        </a>
      </div>
    </article>

    <article class="card cut large-card">
      <h2>{m.seo_sensor_h2()}</h2>
      <div class="stack">
        {#each SENSORS as sensor (sensor.title)}
          <div class="sub-box">
            <div class="sensor-head">
              <h3>{sensor.title()}</h3>
              <span class="tag {sensor.tone}">{sensor.tag()}</span>
            </div>
            <p>{sensor.body()}</p>
          </div>
        {/each}
      </div>
      <a class="card-link" href={href('/polling-rate-test')}>
        {m.seo_f2_link()} →
      </a>
    </article>
  </section>

  <section class="card cut large-card" aria-labelledby="drift-patterns-h2">
    <div class="card-head">
      <h2 id="drift-patterns-h2">{m.drift_patterns_h2()}</h2>
      <span class="head-tag">{m.drift_patterns_sub()}</span>
    </div>
    <div class="pattern-grid">
      {#each PATTERNS as pattern (pattern.num)}
        <article class="pattern-box">
          <svg class="mini-reticle" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" class="m-outer" />
            <circle cx="50" cy="50" r="18" class="m-thresh" />
            <line x1="50" y1="8" x2="50" y2="92" class="m-axis" />
            <line x1="8" y1="50" x2="92" y2="50" class="m-axis" />
            {#each pattern.dots as [cx, cy, warn], i (i)}
              <circle {cx} {cy} r="3.4" class="m-dot" class:warn />
            {/each}
          </svg>
          <div class="pattern-head">
            <span class="num">{pattern.num}</span>
            <h3>{pattern.title()}</h3>
          </div>
          <p>{pattern.body()}</p>
        </article>
      {/each}
    </div>
  </section>

  <section class="card cut large-card" aria-labelledby="drift-faq-h2">
    <div class="card-head">
      <h2 id="drift-faq-h2">{m.seo_faq_h2()}</h2>
      <a
        class="card-link"
        href={href('/help/faq')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.seo_faq_all()} →
      </a>
    </div>
    <div class="faq-grid">
      {#each DRIFT_FAQS as item, idx (item.id)}
        <details class="faq-item" open={idx < 2}>
          <summary>
            <span>{item.q()}</span>
            <span class="chev" aria-hidden="true">▾</span>
          </summary>
          <p>{item.a()}</p>
          {#if item.more}
            <a
              class="card-link"
              href={href(item.more)}
              target="_blank"
              rel="noopener"
              onclick={intoHelp}
            >
              {m.seo_faq_more()} →
            </a>
          {/if}
        </details>
      {/each}
    </div>
  </section>
</div>

<style>
  @layer components {
    .editorial {
      display: grid;
      gap: 24px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 16px 48px;
      padding-inline: 20px;
    }

    @media (max-width: 44.99em) {
      .editorial {
        padding-inline: 14px;
      }
    }

    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 58em) {
      .two-col {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      display: grid;
      align-content: start;
      gap: 10px;
      min-inline-size: 0;
      padding: 18px;
    }

    .large-card {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 20px;
    }

    .large-card > .card-link,
    .large-card > .card-links {
      margin-block-start: auto;
    }

    .card-links {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 18px;
    }

    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px 16px;
    }

    .head-tag {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
    }

    h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.55;
      color: var(--text-muted);
    }

    .steps {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .steps li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-muted);
    }

    .num {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-text);
    }

    .stack {
      display: grid;
      gap: 10px;
    }

    .sub-box {
      display: grid;
      gap: 5px;
      padding: 11px 13px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .sensor-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .tag {
      padding: 1px 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .tag.accent {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .tag.extra {
      border-color: var(--extra);
      color: var(--extra-text);
    }

    .pattern-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }

    @media (max-width: 64em) {
      .pattern-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 36em) {
      .pattern-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .pattern-box {
      display: grid;
      align-content: start;
      gap: 8px;
      padding: 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .mini-reticle {
      display: block;
      inline-size: 86px;
      block-size: 86px;
      margin-inline: auto;
      margin-block-end: 2px;
    }

    .m-outer {
      fill: var(--surface);
      stroke: var(--border);
      stroke-width: 1.2;
    }

    .m-thresh {
      fill: color-mix(in oklab, var(--accent) 12%, transparent);
      stroke: var(--warn);
      stroke-width: 1.1;
      stroke-dasharray: 2.5 2.5;
    }

    .m-axis {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .m-dot {
      fill: color-mix(in oklab, var(--accent) 30%, transparent);
      stroke: var(--accent-text);
      stroke-width: 1.2;
    }

    .m-dot.warn {
      fill: color-mix(in oklab, var(--warn) 38%, transparent);
      stroke: var(--warn);
    }

    .pattern-head {
      display: flex;
      align-items: baseline;
      gap: 7px;
    }

    .pattern-box p {
      font-size: 12.5px;
    }

    .card-link {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .card-link:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .faq-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    @media (max-width: 50em) {
      .faq-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .faq-item {
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      padding: 12px 14px;
    }

    .faq-item summary {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      list-style: none;
      font-size: 13.5px;
      font-weight: 650;
      color: var(--text);
    }

    .faq-item summary::-webkit-details-marker {
      display: none;
    }

    .chev {
      flex: none;
      font-family: var(--font-mono);
      color: var(--text-muted);
      transition: transform 140ms;
    }

    .faq-item[open] .chev {
      transform: rotate(180deg);
    }

    .faq-item p {
      margin-block: 8px 6px;
      font-size: 13px;
    }
  }
</style>
