<!-- An article in Help, a page of its own (docs/plan.md, Help center): its title and description
     from the tree, and the article its load brought. -->
<script lang="ts">
  import { ARTICLES } from '$lib/help/tree';
  import PageHead from '$lib/ui/PageHead.svelte';

  let { data } = $props();

  const article = $derived(ARTICLES[data.id]);
</script>

<PageHead title={article.pageTitle()} description={article.pageDescription()} />

<data.Article />
