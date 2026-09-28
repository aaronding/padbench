<!--
  The mode: Auto, which follows the system, Light or Dark, saved for the next visit. It sits in
  the top bar until the Settings dialog takes it (docs/plan.md, Dialogs).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { MODES, savedMode, setMode, type Mode } from '$lib/styles/mode';
  import { m } from '$lib/paraglide/messages.js';

  const names: Record<Mode, () => string> = {
    auto: m.mode_auto,
    light: m.mode_light,
    dark: m.mode_dark
  };

  // Prerendered pages cannot know the saved choice, so it is read once the page runs; the page
  // itself is already in the right mode, from static/mode.js.
  let mode = $state<Mode>('auto');
  onMount(() => {
    mode = savedMode();
  });

  function choose(next: Mode) {
    mode = next;
    setMode(next);
  }
</script>

<div class="segments" role="group" aria-label={m.mode_label()}>
  {#each MODES as each (each)}
    <button type="button" aria-pressed={mode === each} onclick={() => choose(each)}>
      <span class="bold-width" data-text={names[each]()}>{names[each]()}</span>
    </button>
  {/each}
</div>

<style>
  @layer components {
    .segments {
      display: inline-flex;
    }

    button {
      min-block-size: 32px;
      padding-inline: 10px;
      margin-inline-start: -1px;
      border: 1px solid var(--border);
      background: var(--surface-raised);
      color: var(--text);
    }

    button:first-child {
      margin-inline-start: 0;
    }

    button:hover {
      background: var(--accent-soft);
    }

    button[aria-pressed='true'] {
      position: relative;
      z-index: 1;
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
