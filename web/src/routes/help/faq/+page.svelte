<!--
  The questions frequently asked (docs/plan.md, Help center), each a heading whose id is its
  anchor, its answer, and where to read more: a part of an article, or Privacy.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { QUESTIONS, type Question } from '$lib/help/faq';
  import { ARTICLES, articleOf, helpHref } from '$lib/help/tree';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import PageHead from '$lib/ui/PageHead.svelte';

  /** Where a question's Read more goes, and the page it names. */
  function more(where: NonNullable<Question['more']>) {
    return where === 'privacy'
      ? { href: resolve(localizeHref('/privacy') as Pathname), page: m.privacy_title() }
      : { href: helpHref(where), page: ARTICLES[articleOf(where)].title() };
  }
</script>

<PageHead title={m.help_faq_page_title()} description={m.help_faq_page_description()} />

<div class="faq">
  <h2>{m.help_faq_title()}</h2>
  <p class="lead">{m.help_faq_lead()}</p>
  {#each QUESTIONS as question (question.id)}
    <section aria-labelledby={question.id}>
      <h3 id={question.id}>{question.question()}</h3>
      <p>{question.answer()}</p>
      {#if 'more' in question}
        {@const link = more(question.more)}
        <p><a href={link.href}>{m.help_read_more({ page: link.page })}</a></p>
      {/if}
    </section>
  {/each}
</div>

<style>
  @layer components {
    .faq {
      display: grid;
      gap: 14px;
      max-inline-size: 68ch;
    }

    h2 {
      margin: 0;
      font-size: 26px;
      line-height: 1.2;
    }

    .lead {
      font-size: 16px;
    }

    section {
      display: grid;
      gap: 6px;
      padding-block-start: 14px;
      border-block-start: 1px solid var(--border-subtle);
    }

    h3 {
      margin: 0;
      font-size: 17px;
      line-height: 1.3;
      /* A link to the question opens with it in view, clear of the window's edge. */
      scroll-margin-block-start: 16px;
    }

    p {
      margin: 0;
      font-size: 15px;
      line-height: 1.6;
    }
  }
</style>
