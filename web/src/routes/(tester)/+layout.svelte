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

  let baseView = $state<TesterView>('home');
  const routeId = $derived(page.route.id ?? '');
  const isDialogRoute = $derived(routeId.endsWith('/about') || routeId.endsWith('/privacy'));
  const routeView = (id: string): TesterView | undefined =>
    id.endsWith('/polling-rate-test')
      ? 'polling'
      : id.endsWith('/stick-drift-test')
        ? 'drift'
        : undefined;

  $effect.pre(() => {
    const dedicated = routeView(routeId);
    if (dedicated) baseView = dedicated;
    else if (!isDialogRoute) baseView = 'home';
  });

  const view: TesterView = $derived(routeView(routeId) ?? (isDialogRoute ? baseView : 'home'));
</script>

<Screen {view} {children} />
