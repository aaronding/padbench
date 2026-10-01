<!--
  A page's title and description, as the browser's tab, search engines and link previews read them
  (docs/plan.md, Search engines and link previews). Every page has one; the root layout adds what
  every page shares: its address on padbench.com, the site's name and the preview image.
-->
<script lang="ts">
  let { title, description }: { title: string; description: string } = $props();
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
</svelte:head>
