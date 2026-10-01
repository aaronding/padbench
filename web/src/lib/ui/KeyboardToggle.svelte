<!--
  Keyboard mode's toggle, which ends the row of controller tabs in the Standard view, where
  keyboard mode is available: in a browser, and in the app while its engine runs. On, the keyboard
  is a controller like any other, with a tab of its own beside any other's, which is chosen as it
  comes (see screen-state.svelte.ts).
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';
  import { getKeyboardMode } from './keyboard-mode.svelte';

  const mode = getKeyboardMode();
</script>

{#if mode.available}
  <button
    type="button"
    class="icon-button keyboard-toggle"
    aria-pressed={mode.on}
    aria-label={m.keyboard_mode()}
    title={m.keyboard_mode()}
    onclick={() => mode.toggle()}
  >
    <Icon name="keyboard" />
  </button>
{/if}

<style>
  @layer components {
    .keyboard-toggle {
      margin-inline-start: 4px;
    }

    /* Off, it is outlined, so it reads as a toggle; on, it takes the accent's outline. */
    .keyboard-toggle:not([aria-pressed='true']) {
      border-color: var(--border-subtle);
    }
  }
</style>
