<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import PageHead from '$lib/ui/PageHead.svelte';

  // What padbench is, as structured data for search engines (docs/plan.md, Search engines and link
  // previews): the site, by its name, and the tester, a free web app, at its address in the page's
  // language. It is a data block, which no browser runs, so the security policy needs no hash for
  // it; its < are escaped, so no text can end it early.
  const data = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: m.site_name(), url: 'https://padbench.com/' },
      {
        '@type': 'WebApplication',
        name: m.site_name(),
        url: new URL(localizeHref('/'), 'https://padbench.com').href,
        description: m.home_page_description(),
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      }
    ]
  }).replaceAll('<', '\\u003c');
</script>

<PageHead title={m.home_page_title()} description={m.home_page_description()} />

<svelte:head>
  <!-- The slash in its closing tag is escaped, since ESLint's Svelte parser would take the tag as
       the end of this component's script. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags, no-useless-escape -- our own data, its < escaped -->
  {@html `<script type="application/ld+json">${data}<\/script>`}
</svelte:head>
