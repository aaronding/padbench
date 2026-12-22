<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { baseLocale, getLocale, localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';
  import PollingContent from '$lib/ui/landing/PollingContent.svelte';
  import WebFooter from '$lib/ui/landing/WebFooter.svelte';
  import { faqSchema } from '$lib/ui/landing/faq-data';
  import { POLLING_FAQS } from '$lib/ui/landing/polling-faqs';
  import PollingWorkbench from '$lib/ui/screen/PollingWorkbench.svelte';
  import { getScreen } from '$lib/ui/screen/screen-state.svelte';

  const screen = getScreen();
  const SITE = 'https://padbench.com';
  const locale = getLocale();
  const image = `${SITE}/link-preview${locale === baseLocale ? '' : `-${locale}`}.png`;
  const url = new URL(localizeHref('/polling-rate-test'), SITE).href;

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
            name: m.polling_h1(),
            item: url
          }
        ]
      },
      {
        '@type': 'WebApplication',
        name: `${m.polling_h1()} · ${m.site_name()}`,
        url,
        description: m.polling_page_description(),
        inLanguage: locale,
        image,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      },
      faqSchema(POLLING_FAQS)
    ]
  };
</script>

<PageHead title={m.polling_page_title()} description={m.polling_page_description()} />
<JsonLd {data} />

<div class="tool-stage">
  <PollingWorkbench />
</div>
{#if !screen.focusMode}
  <div class="tool-below">
    <PollingContent />
    <WebFooter />
  </div>
{/if}

<style>
  @layer components {
    .tool-stage {
      padding-block: 14px 12px;
      padding-inline: 0;
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
    }

    .tool-below {
      background: var(--bg);
      border-block-start: 1px solid var(--border-faint);
    }

    :global(:root[data-app]) .tool-below {
      display: none;
    }
  }
</style>
