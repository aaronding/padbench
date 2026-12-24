<!--
  Below-the-fold technical reference and FAQ bento for PadBench's home page on the website
  (hidden inside the desktop app and Focus mode). Pure static HTML + CSS with native <details>
  accordions so it adds zero JavaScript to first paint while giving visitors and search engines
  clear, authoritative controller diagnostic content and direct links into /help/* and tool pages.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { intoHelp } from '../screen/window';
  import { HOME_FAQS } from './home-faqs';

  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  const FEATURES = [
    {
      title: m.seo_f1_title,
      body: m.seo_f1_body,
      link: m.seo_f1_link,
      to: '/help/sticks#drift',
      extra: false,
      help: true
    },
    {
      title: m.seo_f2_title,
      body: m.seo_f2_body,
      link: m.seo_f2_link,
      to: '/polling-rate-test',
      extra: true,
      help: false
    },
    {
      title: m.seo_f3_title,
      body: m.seo_f3_body,
      link: m.seo_f3_link,
      to: '/help/buttons',
      extra: false,
      help: true
    },
    {
      title: m.seo_f4_title,
      body: m.seo_f4_body,
      link: m.seo_f4_link,
      to: '/help/trigger-test',
      extra: true,
      help: true
    },
    {
      title: m.seo_f5_title,
      body: m.seo_f5_body,
      link: m.seo_f5_link,
      to: '/help/motion',
      extra: true,
      help: true
    },
    {
      title: m.seo_f6_title,
      body: m.seo_f6_body,
      link: m.seo_f6_link,
      to: '/help/games',
      extra: false,
      help: true
    }
  ] as const;

  const PADS = [
    { title: m.seo_pad_ps_title, body: m.seo_pad_ps_body },
    { title: m.seo_pad_xb_title, body: m.seo_pad_xb_body },
    { title: m.seo_pad_ns_title, body: m.seo_pad_ns_body },
    { title: m.seo_pad_fg_title, body: m.seo_pad_fg_body }
  ] as const;

  const PIPELINE = [
    { num: '01', title: m.seo_pipe_s1_t, body: m.seo_pipe_s1_b, extra: false },
    { num: '02', title: m.seo_pipe_s2_t, body: m.seo_pipe_s2_b, extra: false },
    { num: '03', title: m.seo_pipe_s3_t, body: m.seo_pipe_s3_b, extra: false },
    { num: '04', title: m.seo_pipe_s4_t, body: m.seo_pipe_s4_b, extra: false },
    { num: '05', title: m.seo_pipe_s5_t, body: m.seo_pipe_s5_b, extra: true }
  ] as const;

  const FAULTS = [
    {
      s: m.seo_fault_1_s,
      c: m.seo_fault_1_c,
      k: m.seo_fault_1_k,
      to: '/help/sticks#drift',
      help: true
    },
    {
      s: m.seo_fault_2_s,
      c: m.seo_fault_2_c,
      k: m.seo_fault_2_k,
      to: '/help/buttons#chatter',
      help: true
    },
    {
      s: m.seo_fault_3_s,
      c: m.seo_fault_3_c,
      k: m.seo_fault_3_k,
      to: '/help/sticks#edge',
      help: true
    },
    {
      s: m.seo_fault_4_s,
      c: m.seo_fault_4_c,
      k: m.seo_fault_4_k,
      to: '/help/triggers',
      help: true
    },
    {
      s: m.seo_fault_5_s,
      c: m.seo_fault_5_c,
      k: m.seo_fault_5_k,
      to: '/polling-rate-test',
      help: false
    },
    {
      s: m.seo_fault_6_s,
      c: m.seo_fault_6_c,
      k: m.seo_fault_6_k,
      to: '/help/not-detected',
      help: true
    }
  ] as const;

  const SENSORS = [
    { title: m.seo_sensor_1_t, tag: m.seo_sensor_1_tag, body: m.seo_sensor_1_b, tone: 'muted' },
    { title: m.seo_sensor_2_t, tag: m.seo_sensor_2_tag, body: m.seo_sensor_2_b, tone: 'accent' },
    { title: m.seo_sensor_3_t, tag: m.seo_sensor_3_tag, body: m.seo_sensor_3_b, tone: 'extra' }
  ] as const;
</script>

<div class="editorial" data-seo-content>
  <!-- 1. What PadBench measures -->
  <section id="measurements" class="block" aria-labelledby="seo-features-h2">
    <div class="section-head">
      <div>
        <h2 id="seo-features-h2">{m.seo_features_h2()}</h2>
        <p class="section-sub">{m.seo_features_sub()}</p>
      </div>
      <a
        class="section-link"
        href={href('/help')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.seo_features_all()} →
      </a>
    </div>
    <div class="feature-grid">
      {#each FEATURES as item (item.to)}
        <article class="card cut" class:extra={item.extra}>
          <h3>{item.title()}</h3>
          <p>{item.body()}</p>
          {#if item.help}
            <a
              class="card-link"
              href={href(item.to)}
              target="_blank"
              rel="noopener"
              onclick={intoHelp}
            >
              {item.link()} →
            </a>
          {:else}
            <a class="card-link" href={href(item.to)}>{item.link()} →</a>
          {/if}
        </article>
      {/each}
    </div>
  </section>

  <!-- 2. Supported controllers + How signals reach your browser -->
  <section id="controllers" class="two-col" aria-labelledby="seo-pads-h2">
    <article class="card cut large-card">
      <div class="card-head">
        <h2 id="seo-pads-h2">{m.seo_pads_h2()}</h2>
        <span class="meta">{m.seo_pads_sub()}</span>
      </div>
      <div class="sub-grid">
        {#each PADS as pad (pad.title)}
          <div class="sub-box">
            <h3>{pad.title()}</h3>
            <p>{pad.body()}</p>
          </div>
        {/each}
      </div>
      <a
        class="card-link"
        href={href('/help/compatibility')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.seo_compat_link()} →
      </a>
    </article>

    <article class="card cut large-card">
      <div class="card-head">
        <h2>{m.seo_pipe_h2()}</h2>
        <span class="meta">{m.seo_pipe_sub()}</span>
      </div>
      <p class="lead-p">{m.seo_pipe_body()}</p>
      <ol class="pipeline">
        {#each PIPELINE as step (step.num)}
          <li class:extra={step.extra}>
            <span class="step-num">{step.num}</span>
            <strong>{step.title()}</strong>
            <span>{step.body()}</span>
          </li>
        {/each}
      </ol>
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

  <!-- 3. Fault self-check table + Stick sensor comparison -->
  <section id="troubleshooting" class="split-col" aria-labelledby="seo-fault-h2">
    <article class="card cut large-card">
      <div class="card-head">
        <h2 id="seo-fault-h2">{m.seo_fault_h2()}</h2>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{m.seo_fault_col_symptom()}</th>
              <th>{m.seo_fault_col_cause()}</th>
              <th>{m.seo_fault_col_check()}</th>
            </tr>
          </thead>
          <tbody>
            {#each FAULTS as row (row.s)}
              <tr>
                <td class="sym">{row.s()}</td>
                <td class="muted">{row.c()}</td>
                <td>
                  {#if row.help}
                    <a
                      class="table-link"
                      href={href(row.to)}
                      target="_blank"
                      rel="noopener"
                      onclick={intoHelp}
                    >
                      {row.k()}
                    </a>
                  {:else}
                    <a class="table-link" href={href(row.to)}>{row.k()}</a>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </article>

    <article class="card cut large-card">
      <div class="card-head">
        <h2>{m.seo_sensor_h2()}</h2>
      </div>
      <div class="sensor-list">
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

  <!-- 4. Frequently asked questions -->
  <section id="faq" class="card cut large-card" aria-labelledby="seo-faq-h2">
    <div class="card-head">
      <h2 id="seo-faq-h2">{m.seo_faq_h2()}</h2>
      <a
        class="section-link"
        href={href('/help/faq')}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
      >
        {m.seo_faq_all()} →
      </a>
    </div>
    <div class="faq-grid">
      {#each HOME_FAQS as item, idx (item.id)}
        <details class="faq-item" open={idx < 2}>
          <summary>
            <span>{item.q()}</span>
            <span class="chev" aria-hidden="true">▾</span>
          </summary>
          <p>{item.a()}</p>
          {#if item.more}
            {#if item.more.startsWith('/help')}
              <a
                class="faq-more"
                href={href(item.more)}
                target="_blank"
                rel="noopener"
                onclick={intoHelp}
              >
                {m.seo_faq_more()} →
              </a>
            {:else}
              <a class="faq-more" href={href(item.more)}>{m.seo_faq_more()} →</a>
            {/if}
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
      gap: 28px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline-start: max(
        0px,
        min(calc((100% + var(--panel-live, 0px) - 84rem) / 2), calc(100% - 84rem))
      );
      margin-inline-end: auto;
      padding-block: 16px 48px;
      padding-inline: 20px;
    }

    @media (max-width: 44.99em) {
      .editorial {
        padding-inline: 14px;
        gap: 20px;
      }
    }

    .block {
      display: grid;
      gap: 14px;
    }

    .section-head,
    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px 16px;
    }

    h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      line-height: 1.25;
      color: var(--text);
    }

    .large-card h2 {
      font-size: 17px;
    }

    h3 {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      line-height: 1.3;
      color: var(--text);
    }

    .section-sub,
    .lead-p {
      margin: 4px 0 0;
      font-size: 14px;
      line-height: 1.55;
      color: var(--text-muted);
    }

    .lead-p {
      margin: 0;
      font-size: 13.5px;
    }

    .meta {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .section-link,
    .card-link,
    .faq-more,
    .table-link {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .section-link:hover,
    .card-link:hover,
    .faq-more:hover,
    .table-link:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      padding: 18px;
    }

    .card.extra .card-link {
      color: var(--extra-text);
    }

    .card p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.55;
      color: var(--text-muted);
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

    .feature-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 62em) {
      .feature-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 38em) {
      .feature-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .split-col {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      gap: 14px;
    }

    @media (max-width: 60em) {
      .two-col,
      .split-col {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .sub-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    @media (max-width: 34em) {
      .sub-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .sub-box {
      display: grid;
      align-content: start;
      gap: 4px;
      padding: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .sub-box p {
      font-size: 13px;
    }

    .pipeline {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    @media (max-width: 42em) {
      .pipeline {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .pipeline li {
      display: grid;
      align-content: start;
      gap: 3px;
      padding: 10px 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
      line-height: 1.35;
      text-align: center;
    }

    .pipeline li.extra {
      border-color: var(--extra-line);
      background: var(--extra-soft);
    }

    .step-num {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      color: var(--accent-text);
    }

    .pipeline li.extra .step-num {
      color: var(--extra-text);
    }

    .pipeline strong {
      color: var(--text);
      font-size: 12.5px;
    }

    .pipeline span:last-child {
      color: var(--text-muted);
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

    .sym {
      font-weight: 600;
      color: var(--text);
    }

    .muted {
      color: var(--text-muted);
    }

    .sensor-list {
      flex: 1;
      display: grid;
      gap: 10px;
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
      line-height: 1.55;
      color: var(--text-muted);
    }
  }
</style>
