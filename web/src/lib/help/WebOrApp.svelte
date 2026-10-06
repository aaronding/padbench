<!--
  A paragraph that differs between the website and the app (docs/plan.md, Help center): the
  website's words, or the app's inside it, as Privacy's paragraphs do. With no words for the app,
  it is the website's alone, as a step only a browser has. Both are on the page, which is
  prerendered for the website and the app alike, and the mark static/mode.js puts on <html> before
  the first paint, in the app, shows one, so Help's window has the app's words from the start.
-->
<script lang="ts">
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
</script>

<p class={[kind, 'web']}>{web()}</p>
{#if app}
  <p class={[kind, 'app']}>{app()}</p>
{/if}

<style>
  :global(:root[data-app]) .web,
  :global(:root:not([data-app])) .app {
    display: none;
  }
</style>
