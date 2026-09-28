<!--
  Get the Windows app (docs/plan.md, Top bar and Dialogs): what the app measures that a browser
  cannot, what it needs, and the Microsoft Store and the installer. Until the first release there
  is nothing to link to, so both say so rather than going nowhere.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const features = [
    m.app_feature_rate,
    m.app_feature_xbox,
    m.app_feature_extras,
    m.app_feature_focus,
    m.app_feature_keyboard
  ];
  const id = $props.id();
</script>

<Dialog {open} {onclose} name="app" title={m.app_title()}>
  <p>{m.app_lead()}</p>
  <ul>
    {#each features as feature, i (i)}
      <li>{feature()}</li>
    {/each}
  </ul>
  <p class="note">{m.app_requirements()}</p>
  <p class="note" {id}>{m.app_coming()}</p>
  {#snippet foot()}
    <button type="button" class="primary" aria-disabled="true" aria-describedby={id}>
      {m.app_store()}
    </button>
    <button type="button" aria-disabled="true" aria-describedby={id}>{m.app_installer()}</button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    ul {
      display: grid;
      gap: 4px;
      margin: 0;
      padding-inline-start: 1.2em;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    button[aria-disabled='true'] {
      color: var(--text-muted);
      border-style: dashed;
      cursor: not-allowed;
    }
  }
</style>
