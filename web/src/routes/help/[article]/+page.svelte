<!-- An article in Help, a page of its own (docs/plan.md, Help center): its title and description
     from the tree, its structured data, and the article its load brought. -->
<script lang="ts">
  import { ARTICLES } from '$lib/help/tree';
  import { helpLanguage } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';

  let { data } = $props();

  const SITE = 'https://padbench.com';
  const article = $derived(ARTICLES[data.id]);
  const url = $derived(new URL(localizeHref(`/help/${data.id}`), SITE).href);
  const structured = $derived({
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
            name: m.help_title(),
            item: new URL(localizeHref('/help'), SITE).href
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: article.title(),
            item: url
          }
        ]
      },
      {
        '@type': 'TechArticle',
        headline: article.title(),
        description: article.pageDescription(),
        url,
        inLanguage: helpLanguage() ?? getLocale(),
        isPartOf: { '@type': 'WebSite', name: m.site_name(), url: `${SITE}/` }
      }
    ]
  });
</script>

<PageHead title={article.pageTitle()} description={article.pageDescription()} />
<JsonLd data={structured} />

<data.Article />
