<!--
  A paragraph that differs between the website and the app (docs/plan.md, Help center): the
  website's words, or the app's once the page runs inside it, as Privacy's paragraphs do. With no
  words for the app, it is the website's alone, as a step only a browser has. The page is
  prerendered as the website's, so the app's words show once it runs.
-->
<script lang="ts">
  import { onMount } from 'svelte';

  /** A message, as Paraglide compiles one. */
  type Message = () => string;

  let {
    web,
    app,
    class: kind
  }: {
    web: Message;
    app?: Message;
    /** The paragraph's class, such as `lead`. */
    class?: string;
  } = $props();

  /** Inside the app, rather than on the website: ui/screen/window.ts's inApp(), asked here
   * itself, since importing that module into Help would split it from the tester's first paint
   * into a chunk of its own, which the load budget feels. */
  let inside = $state(false);
  onMount(() => (inside = '__TAURI_INTERNALS__' in window));
</script>

{#if !inside}
  <p class={kind}>{web()}</p>
{:else if app}
  <p class={kind}>{app()}</p>
{/if}
