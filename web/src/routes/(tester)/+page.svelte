<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { baseLocale, getLocale, localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';
  import { faqSchema } from '$lib/ui/landing/faq-data';
  import { HOME_FAQS } from '$lib/ui/landing/home-faqs';

  const locale = getLocale();
  const image = `https://padbench.com/link-preview${locale === baseLocale ? '' : `-${locale}`}.png`;

  // What PadBench is, as structured data for search engines (docs/plan.md, Search engines and link
  // previews): the site, the free browser utility with its key features, and the visible FAQs.
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: m.site_name(), url: 'https://padbench.com/' },
      {
        '@type': 'WebApplication',
        name: m.site_name(),
        url: new URL(localizeHref('/'), 'https://padbench.com').href,
        description: m.home_page_description(),
        inLanguage: locale,
        image,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements:
          'Requires a modern browser with Gamepad API support; WebHID in Chrome or Edge.',
        featureList: [
          m.seo_f1_title(),
          m.seo_f2_title(),
          m.seo_f3_title(),
          m.seo_f4_title(),
          m.seo_f5_title(),
          m.seo_f6_title()
        ],
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      },
      faqSchema(HOME_FAQS)
    ]
  };
</script>

<PageHead title={m.home_page_title()} description={m.home_page_description()} />
<JsonLd {data} />
