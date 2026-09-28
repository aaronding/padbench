<!--
  Settings (docs/plan.md, Dialogs): the mode, and the motion check's switch. The skin, the
  language and Open recording join it with their features.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import ModePicker from '../ModePicker.svelte';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const motions = getControllers().motions;
</script>

<Dialog {open} {onclose} name="settings" title={m.settings()}>
  <section class="setting">
    <h3>{m.mode_label()}</h3>
    <ModePicker />
  </section>
  <section class="setting">
    <h3>{m.settings_motions()}</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={motions.show}
        onchange={(e) => motions.showNotes(e.currentTarget.checked)}
      />
      {m.settings_motions_show()}
    </label>
  </section>
</Dialog>

<style>
  @layer components {
    .setting {
      display: grid;
      gap: 8px;
      justify-items: start;
    }

    .check {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .check input {
      accent-color: var(--accent);
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
  }
</style>
