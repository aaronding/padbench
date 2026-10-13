<!--
  Help's navigation (docs/plan.md, Help center): each section with its pages, in the tree's order,
  the questions frequently asked first among the first section's, the page shown marked as
  current. Beside the article on a wide screen, and in the menu's panel on a phone, where the
  article is alone. In English until Help reaches the page's language. Its levels read apart by where they stand, not by colour alone: each section's
  name, and its pages indented under it, along a rule that the page shown marks.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { helpLanguage } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import { ARTICLES, SECTIONS, helpHref } from './tree';

  /** The page shown: an article's id, `faq`, or '' for Help's home, from the route, whose id,
   * unlike the address, is the same in every language. */
  const current = $derived(
    page.route.id === '/help/[article]'
      ? (page.params.article ?? '')
      : (page.route.id?.replace(/^\/help\/?/, '') ?? '')
  );
</script>

<nav class="help-nav" aria-label={m.help_topics()} lang={helpLanguage()}>
  {#each SECTIONS as section (section.id)}
    <p class="section" id="help-nav-{section.id}">{section.title()}</p>
    <ul class="articles" aria-labelledby="help-nav-{section.id}">
      {#if section.questions}
        <li>
          <a href={helpHref('faq')} aria-current={current === 'faq' ? 'page' : undefined}>
            {m.help_faq_title()}
          </a>
        </li>
      {/if}
      {#each section.articles as id (id)}
        <li>
          <a href={helpHref(id)} aria-current={current === id ? 'page' : undefined}>
            {ARTICLES[id].title()}
          </a>
        </li>
      {/each}
    </ul>
  {/each}
</nav>

<style>
  @layer components {
    .help-nav {
      display: grid;
      align-content: start;
      padding-block: 20px;
      padding-inline: 12px;
      font-size: 13px;
    }

    ul {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* A section's name, in its own case, bold and as large as its pages' names, which stand
       indented under it, so it reads as easily as they do. */
    .section {
      margin-block: 20px 6px;
      margin-inline: 0;
      padding-inline: 10px;
      font-weight: 700;
      color: var(--text);
    }

    /* The first section's name level with the top of the page beside it. */
    .section:first-child {
      margin-block-start: 0;
    }

    a {
      display: block;
      padding-block: 5px;
      padding-inline: 10px;
      color: var(--text);
      text-decoration: none;
    }

    a:hover {
      background: var(--accent-soft);
    }

    /* A section's articles, indented under its name along a rule, a little in from the name, and
       clear of the rule, so a highlight never covers it; the page shown's mark lies on it. */
    .articles {
      margin-inline-start: 14px;
      padding-inline-start: 4px;
      border-inline-start: 1px solid var(--border);
    }

    .articles li {
      position: relative;
    }

    .articles a[aria-current='page']::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: -6px;
      inline-size: 3px;
      background: var(--accent);
    }

    /* The page shown: marked by its edge and its weight, not by colour alone. */
    a[aria-current='page'] {
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
