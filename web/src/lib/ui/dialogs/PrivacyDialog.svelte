<!--
  Privacy (docs/plan.md, Privacy), also at padbench.com/privacy: that nothing leaves the device
  unless someone sends it, every item kept on the device and how to erase it, and what Cloudflare
  and Microsoft's WebView2 see, which are not PadBench's.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const kept = [
    m.privacy_kept_mode,
    m.privacy_kept_skin,
    m.privacy_kept_layouts,
    m.privacy_kept_notices,
    m.privacy_kept_keyboard,
    m.privacy_kept_details,
    m.privacy_kept_motions
  ];
</script>

<Dialog
  {open}
  {onclose}
  name="privacy"
  title={m.privacy_title()}
  address="padbench.com/privacy"
  wide
>
  <p class="lead">{m.privacy_lead()}</p>
  <p>{m.privacy_reads()}</p>
  <p>{m.privacy_nothing_sent()}</p>
  <p>{m.privacy_host()}</p>
  <section>
    <h3>{m.privacy_kept_heading()}</h3>
    <ul>
      {#each kept as item, i (i)}
        <li>{item()}</li>
      {/each}
    </ul>
  </section>
  <section>
    <h3>{m.privacy_erase_heading()}</h3>
    <p>{m.privacy_erase()}</p>
    <p>{m.privacy_webview()}</p>
  </section>
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .lead {
      font-weight: 700;
    }

    section {
      display: grid;
      gap: 6px;
    }

    h3 {
      margin: 0;
      font-size: 13px;
    }

    ul {
      display: grid;
      gap: 4px;
      margin: 0;
      padding-inline-start: 1.2em;
    }
  }
</style>
