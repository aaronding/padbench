<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { baseLocale, getLocale, localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';

  const locale = getLocale();
  const image = `https://padbench.com/link-preview${locale === baseLocale ? '' : `-${locale}`}.png`;

  // What padbench is, as structured data for search engines (docs/plan.md, Search engines and link
  // previews): the site, by its name, and the tester, a free web app, at its address in the page's
  // language.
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
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      }
    ]
  };
</script>

<PageHead title={m.home_page_title()} description={m.home_page_description()} />
<JsonLd {data} />
