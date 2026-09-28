<!-- About, over the tester: the dialog itself is the screen's (see dialogs.ts). -->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
  <title>{m.about_page_title()}</title>
  <meta name="description" content={m.about_page_description()} />
</svelte:head>
