<script lang="ts">
  import Screen from '$lib/ui/screen/Screen.svelte';
  import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
  <title>{m.page_title()}</title>
  <meta name="description" content={m.page_description()} />
</svelte:head>

<Screen />
