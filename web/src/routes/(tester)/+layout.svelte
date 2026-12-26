<!--
  The tester, whose pages share it: the screen stays as it is while moving between the full tester,
  Polling rate, Stick drift, About or Privacy, so connected controllers and measurements never reset.
  Routed dialogs (/about, /privacy) keep whichever underlying tester view was open before them so
  opening About or Privacy over a tool route does not tear down the active session.
-->
<script lang="ts">
  import { page } from '$app/state';
  import Screen from '$lib/ui/screen/Screen.svelte';
  import type { TesterView } from '$lib/ui/screen/screen-state.svelte';

  let { children } = $props();

  let baseView: TesterView = 'home';
  const view: TesterView = $derived.by(() => {
    const id = page.route.id ?? '';
    if (id.endsWith('/polling-rate-test')) return (baseView = 'polling');
    if (id.endsWith('/stick-drift-test')) return (baseView = 'drift');
    return id.endsWith('/about') || id.endsWith('/privacy') ? baseView : (baseView = 'home');
  });
</script>

<Screen {view} {children} />
