<!--
  Settings, on a touch device (docs/plan.md, Layout): the mode, High contrast and the language,
  which the phone's More menu holds as small controls where a mouse points, drawn here at a
  finger's size. Opened from More on a device whose main pointer is a finger.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import SkinToggle from '../SkinToggle.svelte';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();
</script>

<Dialog {open} {onclose} name="settings" title={m.settings()}>
  <div class="settings">
    <section>
      <h3>{m.mode_label()}</h3>
      <ModePicker />
    </section>
    <section>
      <SkinToggle labelled />
    </section>
    <section>
      <h3>{m.language()}</h3>
      <LanguagePicker />
    </section>
  </div>
</Dialog>

<style>
  @layer components {
    .settings {
      display: grid;
      gap: 20px;
    }

    section {
      display: grid;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 13px;
      font-weight: 650;
      color: var(--text-muted);
    }

    /* A finger's size: 48 pixels high, across the dialog, and 16-pixel text, which also keeps
       iOS from zooming in when the language is chosen. */
    .settings :global(.segments) {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
    }

    .settings :global(:is(.segments > button, .skin, select)) {
      min-block-size: 48px;
      block-size: 48px;
      inline-size: 100%;
      font-size: 16px;
    }
  }
</style>
