<script lang="ts">
  import Controllers from '$lib/ui/Controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
  <title>{m.page_title()}</title>
  <meta name="description" content={m.page_description()} />
</svelte:head>

<main>
  <h1>{m.page_title()}</h1>
  <p>{m.page_description()}</p>
  <Controllers />
</main>
