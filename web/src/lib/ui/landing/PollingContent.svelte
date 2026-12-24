<!--
  Below-the-fold guide and FAQ for /polling-rate-test: focused on WebHID raw packet measurement,
  common polling rate tiers (125–1,000 Hz), wired vs. Bluetooth stability, and polling FAQs.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { intoHelp } from '../screen/window';
  import { POLLING_FAQS } from './polling-faqs';

  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  const STEPS = [
    { num: '01', text: m.polling_how_1 },
    { num: '02', text: m.polling_how_2 },
    { num: '03', text: m.polling_how_3 }
  ] as const;

  const TIERS = [
    { rate: '125 Hz', interval: '8.00 ms', typical: m.polling_tier_125 },
    { rate: '250 Hz', interval: '4.00 ms', typical: m.polling_tier_250 },
    { rate: '500 Hz', interval: '2.00 ms', typical: m.polling_tier_500 },
    { rate: '1,000 Hz', interval: '1.00 ms', typical: m.polling_tier_1000 }
  ] as const;
</script>

<div class="editorial" data-seo-content>
  <section class="two-col" aria-labelledby="polling-how-h2">
    <article class="card cut extra large-card">
      <h2 id="polling-how-h2">{m.polling_how_h2()}</h2>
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
        href={href('/help/polling-rate')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.polling_guide_link()} →
      </a>
    </article>

    <article class="card cut large-card">
      <h2>{m.polling_tiers_h2()}</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{m.polling_tier_col_rate()}</th>
              <th>{m.polling_tier_col_interval()}</th>
              <th>{m.polling_tier_col_typical()}</th>
            </tr>
          </thead>
          <tbody>
            {#each TIERS as tier (tier.rate)}
              <tr>
                <td class="mono strong">{tier.rate}</td>
                <td class="mono muted">{tier.interval}</td>
                <td class="muted">{tier.typical()}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <a
        class="card-link"
        href={href('/help/sources')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.seo_sources_link()} →
      </a>
    </article>
  </section>

  <section class="card cut large-card" aria-labelledby="polling-faq-h2">
    <div class="card-head">
      <h2 id="polling-faq-h2">{m.seo_faq_h2()}</h2>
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
      {#each POLLING_FAQS as item, idx (item.id)}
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

    .large-card > .card-link {
      margin-block-start: auto;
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
      color: var(--extra-text);
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th,
    td {
      padding-block: 9px;
      padding-inline: 0 12px;
      border-block-end: 1px solid var(--border-faint);
      text-align: start;
      vertical-align: top;
    }

    th {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    tbody tr:last-child td {
      border-block-end: 0;
    }

    .mono {
      font-family: var(--font-mono);
      white-space: nowrap;
    }

    .strong {
      font-weight: 700;
      color: var(--extra-text);
    }

    .muted {
      color: var(--text-muted);
    }

    .card-link {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .card.extra .card-link {
      color: var(--extra-text);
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
