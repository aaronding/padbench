<!--
  WebHID, where the browser has none, as Safari, Firefox and Chrome on Android have none
  (docs/plan.md, WebHID: opt-in, pad by pad): what it measures and sets, and that it runs in Chrome
  or Edge on a computer. Choosing WebHID on a pad opens it, as do Light and Triggers on a pad the
  Gamepad API reads.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const features = [
    m.webhid_feature_rate,
    m.webhid_feature_presses,
    m.webhid_feature_extras,
    m.webhid_feature_unreported,
    m.webhid_feature_reports,
    m.webhid_feature_writes
  ];
</script>

<Dialog {open} {onclose} name="webhid" title={m.webhid_title()}>
  <p>{m.webhid_lead()}</p>
  <ul>
    {#each features as feature, i (i)}
      <li>{feature()}</li>
    {/each}
  </ul>
  <p><strong>{m.webhid_where()}</strong></p>
  <p class="note">{m.webhid_xbox()}</p>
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
  }
</style>
