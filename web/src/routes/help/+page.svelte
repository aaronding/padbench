<!--
  Help's home (docs/plan.md, Help center): what Help is in a line, the questions people ask first,
  each opening its answer at /help/faq, every section with its articles, in the tree's order, and
  Privacy in a line, leading to /privacy, the one full account.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { FIRST, QUESTIONS } from '$lib/help/faq';
  import { ARTICLES, SECTIONS, helpHref } from '$lib/help/tree';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import JsonLd from '$lib/ui/JsonLd.svelte';
  import PageHead from '$lib/ui/PageHead.svelte';

  const first = QUESTIONS.filter((question) => FIRST.includes(question.id));
  const SITE = 'https://padbench.com';
  const data = {
    '@context': 'https://schema.org',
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
      }
    ]
  };
</script>

<PageHead title={m.help_page_title()} description={m.help_page_description()} />
<JsonLd {data} />

<div class="home">
  <h1>{m.help_title()}</h1>
  <p class="lead">{m.help_lead()}</p>

  <section class="cut" aria-labelledby="help-asked">
    <h2 id="help-asked">{m.help_faq_title()}</h2>
    <ul>
      {#each first as question (question.id)}
        <li><a href={helpHref(`faq#${question.id}`)}>{question.question()}</a></li>
      {/each}
    </ul>
    <a class="every" href={helpHref('faq')}>{m.help_faq_every()}</a>
  </section>

  {#each SECTIONS as section (section.id)}
    <section class="cut" aria-labelledby="help-{section.id}">
      <h2 id="help-{section.id}">{section.title()}</h2>
      <p>{section.about()}</p>
      <ul>
        {#each section.articles as id (id)}
          <li>
            <a href={helpHref(id)}>{ARTICLES[id].title()}</a>
            <span class="about">{ARTICLES[id].about()}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  <section class="cut" aria-labelledby="help-privacy">
    <h2 id="help-privacy">{m.privacy_title()}</h2>
    <p>{m.help_privacy_about()}</p>
    <a class="every" href={resolve(localizeHref('/privacy') as Pathname)}>
      {m.help_privacy_more()}
    </a>
  </section>
</div>

<style>
  @layer components {
    .home {
      display: grid;
      gap: 16px;
      max-inline-size: 68ch;
    }

    h1 {
      margin: 0;
      font-size: 26px;
      line-height: 1.2;
    }

    .lead {
      margin: 0;
      font-size: 16px;
      line-height: 1.6;
    }

    section {
      display: grid;
      gap: 8px;
      padding: 16px;
    }

    h2 {
      margin: 0;
      font-size: 16px;
    }

    section p {
      margin: 0;
      color: var(--text-muted);
    }

    ul {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 15px;
    }

    li {
      display: grid;
      gap: 2px;
    }

    .about {
      font-size: 13px;
      color: var(--text-muted);
    }

    .every {
      justify-self: start;
      font-weight: 600;
    }
  }
</style>
