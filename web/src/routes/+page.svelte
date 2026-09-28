<script lang="ts">
  import Controllers from '$lib/ui/Controllers.svelte';
  import TopBar from '$lib/ui/TopBar.svelte';
  import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
  <title>{m.page_title()}</title>
  <meta name="description" content={m.page_description()} />
</svelte:head>

<TopBar />
<main>
  <p>{m.page_description()}</p>
  <Controllers />
</main>

<style>
  @layer components {
    main {
      padding: 12px 16px 24px;
    }
  }
</style>
