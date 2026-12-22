<!--
  Below-the-fold guide and FAQ for /stick-drift-test: focused on release-based drift detection,
  recommended dead zones, outer circularity, potentiometer/Hall/TMR sensors, and drift FAQs.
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
    { num: '03', text: m.drift_how_3 }
  ] as const;

  const REASONS = [
    { title: m.drift_why_1_t, body: m.drift_why_1_b },
    { title: m.drift_why_2_t, body: m.drift_why_2_b },
    { title: m.drift_why_3_t, body: m.drift_why_3_b }
  ] as const;

  const SENSORS = [
    { title: m.seo_sensor_1_t, tag: m.seo_sensor_1_tag, body: m.seo_sensor_1_b, tone: 'muted' },
    { title: m.seo_sensor_2_t, tag: m.seo_sensor_2_tag, body: m.seo_sensor_2_b, tone: 'accent' },
    { title: m.seo_sensor_3_t, tag: m.seo_sensor_3_tag, body: m.seo_sensor_3_b, tone: 'extra' }
  ] as const;
</script>

<div class="editorial" data-seo-content>
  <section class="two-col" aria-labelledby="drift-how-h2">
    <article class="card cut panel">
      <h2 id="drift-how-h2">{m.drift_how_h2()}</h2>
      <ol class="steps">
        {#each STEPS as step (step.num)}
          <li>
            <span class="num">{step.num}</span>
            <span>{step.text()}</span>
          </li>
        {/each}
      </ol>
      <a
        class="card-link"
        href={href('/help/sticks')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.drift_guide_link()} →
      </a>
    </article>

    <article class="card cut panel">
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
    </article>
  </section>

  <section class="block" aria-labelledby="drift-why-h2">
    <h2 id="drift-why-h2">{m.drift_why_h2()}</h2>
    <div class="three-col">
      {#each REASONS as item (item.title)}
        <article class="card cut">
          <h3>{item.title()}</h3>
          <p>{item.body()}</p>
        </article>
      {/each}
    </div>
  </section>

  <section class="card cut panel" aria-labelledby="drift-faq-h2">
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

    .block {
      display: grid;
      gap: 12px;
    }

    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .three-col {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 58em) {
      .two-col,
      .three-col {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: grid;
      align-content: start;
      gap: 10px;
      min-inline-size: 0;
      padding: 18px;
    }

    .panel {
      gap: 14px;
      padding: 20px;
    }

    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px 16px;
    }

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
    }

    h3 {
      margin: 0;
      font-size: 14.5px;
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
      gap: 4px;
      padding: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .sensor-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .tag {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-muted);
    }

    .tag.accent {
      color: var(--accent-text);
    }

    .tag.extra {
      color: var(--extra-text);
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
