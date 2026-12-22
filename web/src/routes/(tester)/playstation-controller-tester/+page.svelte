<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { ARTICLES } from '$lib/help/content/tree';
  import { m } from '$lib/paraglide/messages.js';
  import { baseLocale, getLocale, localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';
  import WebFooter from '$lib/ui/landing/WebFooter.svelte';
  import PadFrame from '$lib/ui/pad/PadFrame.svelte';
  import SonyPad from '$lib/ui/pad/SonyPad.svelte';
  import { intoHelp } from '$lib/ui/screen/window';

  const SITE = 'https://padbench.com';
  const locale = getLocale();
  const image = `${SITE}/link-preview${locale === baseLocale ? '' : `-${locale}`}.png`;
  const url = new URL(localizeHref('/playstation-controller-tester'), SITE).href;
  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  let model = $state<'dualsense' | 'dualshock-4'>('dualsense');

  const CARDS = [
    { title: m.ps_card_triggers, body: m.ps_card_triggers_desc, badge: 'WebHID', extra: true },
    { title: m.ps_card_lights, body: m.ps_card_lights_desc, badge: 'WebHID', extra: true },
    { title: m.ps_card_touch, body: m.ps_card_touch_desc, badge: 'WebHID', extra: true },
    { title: m.ps_card_haptics, body: m.ps_card_haptics_desc, badge: 'USB · BT', extra: false }
  ] as const;

  const FEATURES = [
    { title: m.ps_f1_t, body: m.ps_f1_b, to: '/help/trigger-test', extra: true, help: true },
    { title: m.ps_f2_t, body: m.ps_f2_b, to: '/help/vibration#lights', extra: true, help: true },
    { title: m.ps_f3_t, body: m.ps_f3_b, to: '/help/buttons', extra: false, help: true },
    { title: m.ps_f4_t, body: m.ps_f4_b, to: '/help/motion', extra: true, help: true },
    { title: m.ps_f5_t, body: m.ps_f5_b, to: '/help/full-report', extra: true, help: true },
    { title: m.ps_f6_t, body: m.ps_f6_b, to: '/stick-drift-test', extra: false, help: false }
  ] as const;

  const RELATED = [
    { slug: 'trigger-test', to: '/help/trigger-test' },
    { slug: 'vibration', to: '/help/vibration#lights' },
    { slug: 'motion', to: '/help/motion' },
    { slug: 'full-report', to: '/help/full-report' },
    { slug: 'sticks', to: '/help/sticks' },
    { slug: 'polling-rate', to: '/help/polling-rate' }
  ] as const;

  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: m.site_name(),
            item: new URL(localizeHref('/'), SITE).href
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: m.ps_h1(),
            item: url
          }
        ]
      },
      {
        '@type': 'WebApplication',
        name: `${m.ps_h1()} · ${m.site_name()}`,
        url,
        description: m.ps_page_description(),
        inLanguage: locale,
        image,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      }
    ]
  };
</script>

<PageHead title={m.ps_page_title()} description={m.ps_page_description()} />
<JsonLd {data} />

<!-- Above-the-fold PlayStation hardware hero workbench -->
<section class="brand-stage" aria-labelledby="ps-h1">
  <div class="brand-inner">
    <div class="banner">
      <h1 id="ps-h1">{m.ps_h1()}</h1>
      <div class="banner-right">
        <span class="platforms">{m.ps_platforms()}</span>
        <a class="full-link" href={href('/')}>{m.wb_open_full()} →</a>
      </div>
    </div>

    <div class="bento">
      <article class="card cut main-card">
        <div class="card-head">
          <div class="waiting-pill">
            <span class="lamp" aria-hidden="true"></span>
            <span class="wait-status">{m.wb_waiting()}</span>
            <span class="wait-hint">· {m.wb_waiting_hint()}</span>
          </div>
          <div class="switch" role="group" aria-label={m.wb_preview_label()}>
            <button
              type="button"
              aria-pressed={model === 'dualsense'}
              onclick={() => (model = 'dualsense')}
            >
              {m.ps_tab_dualsense()}
            </button>
            <button
              type="button"
              aria-pressed={model === 'dualshock-4'}
              onclick={() => (model = 'dualshock-4')}
            >
              {m.ps_tab_ds4()}
            </button>
          </div>
        </div>

        <div class="pad-box" aria-hidden="true">
          <PadFrame layout="pad" skin={model}><SonyPad skin={model} /></PadFrame>
        </div>

        <p class="lead">{m.ps_coming_soon()}</p>
      </article>

      <div class="side-grid">
        {#each CARDS as item (item.title)}
          <section class="card cut inst" class:extra={item.extra}>
            <div class="inst-head">
              <h2>{item.title()}</h2>
              <span class="badge" class:extra-badge={item.extra}>{item.badge}</span>
            </div>
            <p class="inst-body">{item.body()}</p>
          </section>
        {/each}
      </div>
    </div>
  </div>
</section>

<!-- Below-the-fold PlayStation features & related Help articles -->
<div class="below">
  <div class="editorial">
    <section class="block" aria-labelledby="ps-feat-h2">
      <div class="sec-head">
        <div>
          <h2 id="ps-feat-h2">{m.ps_feat_h2()}</h2>
          <p class="sub">{m.ps_feat_sub()}</p>
        </div>
        <a class="sec-link" href={href('/')}>{m.wb_open_full()} →</a>
      </div>
      <div class="three-col">
        {#each FEATURES as feat (feat.title)}
          <article class="card cut feat" class:extra={feat.extra}>
            <h3>{feat.title()}</h3>
            <p>{feat.body()}</p>
            {#if feat.help}
              <a
                class="card-link"
                href={href(feat.to)}
                target="_blank"
                rel="noopener"
                onclick={intoHelp}
              >
                {m.seo_faq_more()} →
              </a>
            {:else}
              <a class="card-link" href={href(feat.to)}>{m.seo_faq_more()} →</a>
            {/if}
          </article>
        {/each}
      </div>
    </section>

    <section class="block" aria-labelledby="ps-articles-h2">
      <div class="sec-head">
        <div>
          <h2 id="ps-articles-h2">{m.brand_articles_h2()}</h2>
          <p class="sub">{m.brand_articles_sub()}</p>
        </div>
        <a class="sec-link" href={href('/help')} target="_blank" rel="noopener" onclick={intoHelp}>
          {m.seo_features_all()} →
        </a>
      </div>
      <div class="three-col">
        {#each RELATED as item (item.slug)}
          {@const art = ARTICLES[item.slug]}
          <a
            class="card cut art-card"
            href={href(item.to)}
            target="_blank"
            rel="noopener"
            onclick={intoHelp}
          >
            <h3>{art.title()}</h3>
            <p>{art.about()}</p>
            <span class="card-link">{m.seo_faq_more()} →</span>
          </a>
        {/each}
      </div>
    </section>
  </div>

  <WebFooter />
</div>

<style>
  @layer components {
    .brand-stage {
      padding-block: 16px 24px;
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
    }

    .brand-inner,
    .editorial {
      display: grid;
      gap: 16px;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-inline: 20px;
    }

    .editorial {
      gap: 32px;
      padding-block: 36px 40px;
    }

    .below {
      background: var(--bg);
      border-block-start: 1px solid var(--border-faint);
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
      font-size: clamp(22px, 2.4vw, 30px);
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
    }

    .platforms {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-muted);
    }

    .full-link,
    .sec-link,
    .card-link {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .full-link:hover,
    .sec-link:hover,
    .card-link:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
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

    .card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      min-inline-size: 0;
    }

    .card.extra {
      --cut-fill: color-mix(in oklab, var(--surface), var(--extra-soft) 50%);
      --cut-line: color-mix(in oklab, var(--extra), var(--border-subtle) 60%);
      --cut-notch: var(--extra);
    }

    .card-head {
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

    .lamp {
      inline-size: 8px;
      block-size: 8px;
      background: var(--accent);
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

    .switch {
      display: inline-flex;
      gap: 4px;
    }

    .switch button {
      --cut-control: 0px;
      min-block-size: 28px;
      padding-inline: 9px;
      border: 1px solid var(--border-subtle);
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 550;
    }

    .switch button[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 700;
    }

    .pad-box {
      inline-size: min(100%, 26rem);
      margin-inline: auto;
      padding-block: 6px;
    }

    .lead {
      margin: 0;
      padding-block-start: 10px;
      border-block-start: 1px solid var(--border-subtle);
      font-size: 13px;
      line-height: 1.55;
      color: var(--text-muted);
    }

    .side-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 38em) {
      .side-grid {
        grid-template-columns: minmax(0, 1fr);
      }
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
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.05em;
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

    .inst-body {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text-muted);
    }

    .block {
      display: grid;
      gap: 14px;
    }

    .sec-head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 8px 16px;
    }

    .sec-head h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--text);
    }

    .sub {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: var(--text-muted);
    }

    .three-col {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 58em) {
      .three-col {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 38em) {
      .three-col {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .feat h3,
    .art-card h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .feat p,
    .art-card p {
      margin: 0;
      flex: 1;
      font-size: 13px;
      line-height: 1.55;
      color: var(--text-muted);
    }

    .art-card {
      text-decoration: none;
      transition: transform 120ms;
    }

    .art-card:hover {
      --cut-line: var(--accent);
      transform: translateY(-1px);
    }
  }
</style>
