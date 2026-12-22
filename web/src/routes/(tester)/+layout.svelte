<!--
  The tester, whose pages share it: the screen stays as it is while moving between the full tester,
  Polling rate, About or Privacy, so connected controllers and measurements never reset.
  Routed dialogs (/about, /privacy) keep whichever underlying tester view was open before them so
  opening About or Privacy over /polling-rate-test does not tear down the active polling session.
-->
<script lang="ts">
  import { page } from '$app/state';
  import Screen from '$lib/ui/screen/Screen.svelte';
  import type { TesterView } from '$lib/ui/screen/screen-state.svelte';

  let { children } = $props();

  let baseView = $state<TesterView>('home');
  const routeId = $derived(page.route.id ?? '');
  const isDialogRoute = $derived(routeId.endsWith('/about') || routeId.endsWith('/privacy'));

  $effect.pre(() => {
    if (routeId.endsWith('/polling-rate-test')) baseView = 'polling';
    else if (!isDialogRoute) baseView = 'home';
  });

  const view: TesterView = $derived(
    routeId.endsWith('/polling-rate-test') ? 'polling' : isDialogRoute ? baseView : 'home'
  );
</script>

<Screen {view} {children} />
