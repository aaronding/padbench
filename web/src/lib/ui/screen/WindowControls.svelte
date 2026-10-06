<!--
  The app window's minimise, maximise and close buttons, at the end of the top bar, which is the
  window's title bar: the app has no system one. They are drawn as Windows draws its own, full
  height and square, with close turning red, since that is where people look for them. Maximise
  says Restore while the window is maximised, which the window reports again on every resize.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { inApp, isMaximized, windowControl } from './window';

  let maximized = $state(false);

  onMount(() => {
    // Help's pages carry these on the website too, hidden, and ask nothing of a window there.
    if (!inApp()) return;
    const check = () => isMaximized().then((now) => (maximized = now));
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  });
</script>

<div class="window-controls">
  <button type="button" aria-label={m.window_minimise()} onclick={() => windowControl('minimize')}>
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" /></svg>
  </button>
  <button
    type="button"
    aria-label={maximized ? m.window_restore() : m.window_maximise()}
    onclick={() => windowControl('toggle_maximize')}
  >
    <svg viewBox="0 0 10 10" aria-hidden="true">
      {#if maximized}
        <path d="M0.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" />
      {:else}
        <path d="M0.5 0.5h9v9h-9z" />
      {/if}
    </svg>
  </button>
  <button
    type="button"
    class="close"
    aria-label={m.window_close()}
    onclick={() => windowControl('close')}
  >
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="m0.5 0.5 9 9M9.5 0.5l-9 9" /></svg>
  </button>
</div>

<style>
  @layer components {
    .window-controls {
      display: flex;
      align-self: stretch;
      margin-inline-end: calc(-1 * var(--gutter, 0px));
    }

    button {
      --cut-control: 0px;
      display: grid;
      place-items: center;
      inline-size: 46px;
      border: 0;
      background: none;
      color: var(--text);
    }

    button:hover {
      background: color-mix(in oklab, var(--text) 10%, transparent);
    }

    button:focus-visible {
      outline-offset: -2px;
    }

    .close:hover {
      background: var(--window-close);
      color: var(--on-window-close);
    }

    svg {
      inline-size: 10px;
      block-size: 10px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1;
      shape-rendering: crispEdges;
    }

    @media (forced-colors: active) {
      button:hover,
      .close:hover {
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
