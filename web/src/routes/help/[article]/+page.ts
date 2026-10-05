// Help's articles (docs/plan.md, Help center): one route for them all, prerendered for each article
// in the tree, so the route table every page loads, the tester's first paint among them, gains one
// entry however many articles there are. Each article's component is a chunk of its own, loaded as
// its page opens, before the page is drawn, so the prerendered page carries it whole. Only the
// tree's articles have pages, so an id outside it is a fault, not a page to show.
import type { Component } from 'svelte';
import { ARTICLES, componentName, type ArticleId } from '$lib/help/tree';
import type { EntryGenerator, PageLoad } from './$types';

const components = import.meta.glob<{ default: Component }>(
  '../../../lib/help/content/articles/*.svelte'
);

export const entries: EntryGenerator = () => Object.keys(ARTICLES).map((article) => ({ article }));

export const load: PageLoad = async ({ params }) => {
  const id = params.article as ArticleId;
  const component = components[`../../../lib/help/content/articles/${componentName(id)}.svelte`];
  if (!(id in ARTICLES) || !component) throw new Error(`Help has no article ${id}`);
  return { id, Article: (await component()).default };
};
