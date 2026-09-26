<script lang="ts">
  import { onMount } from 'svelte';
  import type { Pathname } from '$app/types';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import type { InputSource } from '$lib/input/contract';
  import { Controllers, setControllers } from '$lib/input/controllers.svelte';
  import { EngineSource } from '$lib/input/engine';
  import { GamepadSource } from '$lib/input/gamepad';
  import { locales, localizeHref } from '$lib/paraglide/runtime';

  let { children } = $props();

  // Sources start here, in the root layout, so moving between pages does not reset them; and
  // after the page mounts, since pages are prerendered in Node, which has no controllers.
  const controllers = new Controllers();
  setControllers(controllers);

  onMount(() => {
    controllers.restoreDetails();
    let source: InputSource | undefined;
    // Inside the app the engine reads the pads; everywhere else the browser does.
    if ('__TAURI_INTERNALS__' in window) source = new EngineSource();
    else if (typeof navigator.getGamepads === 'function') source = new GamepadSource();
    if (source) source.start(controllers);
    else controllers.status('gamepad', 'unavailable');
    return () => source?.stop();
  });
</script>

{@render children()}

<!-- One link per language, hidden, so the prerenderer finds and builds every language's pages. -->
<div style="display:none">
  {#each locales as locale (locale)}
    <a href={resolve(localizeHref(page.url.pathname, { locale }) as Pathname)}>{locale}</a>
  {/each}
</div>
