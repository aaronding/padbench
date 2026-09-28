<!--
  In the app, while the engine captures the mapped keys, the first notice on the stage says so,
  for as long as capture lasts, with the button that turns it off; nothing can hide it. And
  wherever the engine refused to start capture, a line says so. See docs/plan.md, Keyboard source.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { getKeyboardMode } from './keyboard-mode.svelte';

  const mode = getKeyboardMode();
</script>

{#if mode.inApp && mode.on}
  <div class="notice" role="status">
    <p>{m.keyboard_capture_on()}</p>
    <button type="button" onclick={() => mode.capture({})}>{m.keyboard_capture_stop()}</button>
  </div>
{:else if mode.failed && !mode.on}
  <div class="notice" role="status">
    <p>{m.keyboard_capture_failed()}</p>
  </div>
{/if}

<style>
  @layer components {
    .notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      max-inline-size: min(46rem, 94%);
      padding-block: 7px;
      padding-inline: 12px 8px;
      border: 2px solid var(--warn);
      background: var(--surface-raised);
      font-size: 13px;
      filter: drop-shadow(0 4px 10px var(--shadow));
    }

    p {
      flex: 1 1 18rem;
      margin: 0;
      font-weight: 600;
    }

    button {
      min-block-size: 30px;
      padding-inline: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    button:hover {
      background: var(--accent-soft);
    }
  }
</style>
