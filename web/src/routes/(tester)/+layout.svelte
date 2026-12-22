<!--
  The tester, whose pages share it: the screen stays as it is while moving between the full tester,
  Stick drift, Polling rate, About or Privacy, so connected controllers and measurements never reset.
-->
<script lang="ts">
  import { page } from '$app/state';
  import Screen from '$lib/ui/screen/Screen.svelte';
  import type { TesterView } from '$lib/ui/screen/screen-state.svelte';

  let { children } = $props();

  const view: TesterView = $derived(
    page.route.id?.endsWith('/stick-drift-test')
      ? 'drift'
      : page.route.id?.endsWith('/polling-rate-test')
        ? 'polling'
        : page.route.id?.endsWith('/playstation-controller-tester')
          ? 'playstation'
          : page.route.id?.endsWith('/nintendo-controller-tester')
            ? 'nintendo'
            : 'home'
  );
</script>

<Screen {view} {children} />
