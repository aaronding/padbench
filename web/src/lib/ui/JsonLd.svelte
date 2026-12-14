<!--
  A JSON-LD block in the page's head for search engines (docs/plan.md, Search engines and link
  previews). It is a data block, which no browser runs, so the security policy needs no hash for
  it; its < are escaped, so no text can end it early.
-->
<script lang="ts">
  let { data }: { data: Record<string, unknown> } = $props();

  const json = $derived(JSON.stringify(data).replaceAll('<', '\\u003c'));
</script>

<svelte:head>
  <!-- The slash in its closing tag is escaped, since ESLint's Svelte parser would take the tag as
       the end of this component's script. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags, no-useless-escape -- our own data, its < escaped -->
  {@html `<script type="application/ld+json">${json}<\/script>`}
</svelte:head>
