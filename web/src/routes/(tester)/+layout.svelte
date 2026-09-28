<!--
  The tester, whose pages share it: the screen stays as it is while About or Privacy opens over it
  at its own address, and closes again (docs/plan.md, Dialogs).
-->
<script lang="ts">
  import Screen from '$lib/ui/screen/Screen.svelte';

  let { children } = $props();
</script>

<Screen />

{@render children()}
