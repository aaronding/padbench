<!--
  An article in Help (docs/plan.md, Help center): its section, its name as the page's heading,
  what is on the page, from its anchors in the tree, and the article itself, whose headings carry
  those anchors as their ids, with headings of their own within a part where it needs them. The
  article's own markup stays plain, headings, paragraphs, lists, tables and figures, styled here.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { ARTICLES, sectionOf, type ArticleId } from './tree';

  let { id, children }: { id: ArticleId; children: Snippet } = $props();

  const article = $derived(ARTICLES[id]);
  const anchors = $derived(Object.entries(article.anchors));
</script>

<article class="article">
  <p class="eyebrow">{sectionOf(id).title()}</p>
  <h1>{article.title()}</h1>
  <nav class="contents" aria-labelledby="on-this-page">
    <span id="on-this-page" class="label">{m.help_on_this_page()}</span>
    <ul>
      {#each anchors as [anchor, heading] (anchor)}
        <li><a href="#{anchor}">{heading()}</a></li>
      {/each}
    </ul>
  </nav>
  {@render children()}
</article>

<style>
  @layer components {
    .article {
      display: grid;
      gap: 14px;
      max-inline-size: 68ch;
    }

    /* The section's name over the article's, and the name of what is on the page, in their own
       case, so they read as easily as the words around them. */
    .eyebrow,
    .label {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-muted);
    }

    h1 {
      margin: 0;
      font-size: 26px;
      line-height: 1.2;
    }

    .contents {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 12px;
      font-size: 13px;
    }

    .contents ul {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .article :global(h2) {
      margin: 14px 0 0;
      font-size: 18px;
      line-height: 1.3;
      /* A link to the part opens with its heading in view, clear of the window's edge (and clear
         of the sticky 52px website header below). */
      scroll-margin-block-start: 16px;
    }

    :global(:root:not([data-app])) .article :global(h2) {
      scroll-margin-block-start: 72px;
    }

    /* A heading within a part, which no link opens at. */
    .article :global(h3) {
      margin: 6px 0 0;
      font-size: 15px;
      line-height: 1.4;
    }

    .article :global(p) {
      margin: 0;
      font-size: 15px;
      line-height: 1.6;
    }

    .article :global(.lead) {
      font-size: 16px;
    }

    .article > :global(ul) {
      display: grid;
      gap: 6px;
      margin: 0;
      padding-inline-start: 1.3em;
      font-size: 15px;
      line-height: 1.6;
    }

    /* A table, in a box that scrolls sideways should it be wider than a phone. A cell that says
       whether something works has a mark beside its words, which say it too. */
    .article :global(.table) {
      overflow-x: auto;
    }

    .article :global(table) {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: 14px;
      line-height: 1.4;
    }

    .article :global(:is(th, td)) {
      padding-block: 7px;
      padding-inline: 8px;
      border-block-end: 1px solid var(--border-subtle);
      text-align: start;
      vertical-align: top;
    }

    .article :global(thead th) {
      font-size: 12px;
      color: var(--text-muted);
      border-block-end-color: var(--border);
    }

    .article :global(th[scope='row']) {
      font-weight: 600;
    }

    .article :global(th[scope='rowgroup']) {
      padding-block-start: 14px;
      font-size: 13px;
      font-weight: 750;
    }

    .article :global(td:is(.yes, .partly, .no)::before) {
      content: '';
      display: inline-block;
      inline-size: 7px;
      block-size: 7px;
      margin-inline-end: 6px;
      border-radius: 50%;
      vertical-align: 0.1em;
      background: var(--good);
    }

    .article :global(td.partly::before) {
      background: var(--warn);
    }

    .article :global(td.no::before) {
      background: var(--bad);
    }

    /* The reader's own row or column, where the page can tell it: tinted in the accent, and named
       Yours beside its heading, so it shows in words as well as in colour. */
    .article :global(:is(tr.yours > *, th.yours, td.yours)) {
      background: var(--accent-soft);
    }

    .article :global(.tag) {
      display: inline-block;
      margin-inline-start: 6px;
      padding-inline: 4px;
      background: var(--accent-fill);
      color: var(--on-accent);
      font-size: 11px;
      font-weight: 700;
      line-height: 16px;
    }

    /* In a column's heading, under its name, so the column grows no wider. */
    .article :global(thead .tag) {
      display: block;
      inline-size: fit-content;
      margin-block-start: 3px;
      margin-inline-start: 0;
    }

    /* On a phone, a table with a column for every browser still fits across. */
    @media (max-width: 44.99em) {
      .article :global(table) {
        font-size: 12px;
      }

      .article :global(thead th) {
        font-size: 11px;
      }

      .article :global(:is(th, td)) {
        padding-inline: 4px;
      }

      .article :global(td:is(.yes, .partly, .no)::before) {
        margin-inline-end: 4px;
      }

      .article :global(.tag) {
        font-size: 10px;
      }
    }
  }
</style>
