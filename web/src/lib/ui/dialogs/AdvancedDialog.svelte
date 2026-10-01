<!--
  Advanced mode, where the browser has no WebHID, as Safari, Firefox and Chrome on Android have
  none (docs/plan.md, WebHID: opt-in advanced mode): what it measures, and that it runs in Chrome
  or Edge on a computer. Choosing Advanced in the top bar opens it.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const features = [
    m.advanced_feature_rate,
    m.advanced_feature_presses,
    m.advanced_feature_extras,
    m.advanced_feature_unreported,
    m.advanced_feature_reports
  ];
</script>

<Dialog {open} {onclose} name="advanced" title={m.advanced_title()}>
  <p>{m.advanced_lead()}</p>
  <ul>
    {#each features as feature, i (i)}
      <li>{feature()}</li>
    {/each}
  </ul>
  <p><strong>{m.advanced_where()}</strong></p>
  <p class="note">{m.advanced_xbox()}</p>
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
