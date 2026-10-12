<!--
  Privacy (docs/plan.md, Privacy), also at padbench.com/privacy, saying only what applies where it
  is read: that nothing leaves the device unless someone sends it; on the website what the page
  loads, what Cloudflare sees, and when and why the microphone is asked for, and in the app that it
  loads nothing, its update check and
  Microsoft's WebView2, which are not PadBench's; and every item kept on the device, where, for how
  long and how to erase it. The page is prerendered as the website's, and the app's shows once it
  runs, which in the app is before the dialog can open.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { inApp } from '../screen/window';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  /** Inside the app, rather than on the website. */
  let app = $state(false);
  onMount(() => (app = inApp()));

  const kept = $derived([
    m.privacy_kept_mode,
    m.privacy_kept_skin,
    m.privacy_kept_language,
    m.privacy_kept_layouts,
    m.privacy_kept_controls,
    m.privacy_kept_presses,
    m.privacy_kept_notices,
    m.privacy_kept_panel,
    m.privacy_kept_keyboard,
    m.privacy_kept_details,
    m.privacy_kept_shooter,
    m.privacy_kept_racing,
    ...(app
      ? [m.privacy_kept_tab_app]
      : [
          m.privacy_kept_sources,
          m.privacy_kept_webhid,
          m.privacy_kept_microphone,
          m.privacy_kept_tab
        ])
  ]);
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
  {#if app}
    <p>{m.privacy_reads_app()}</p>
    <p>{m.privacy_nothing_sent_app()}</p>
    <p>{m.privacy_loads_app()}</p>
    <p>{m.privacy_updates()}</p>
    <p>{m.privacy_webview()}</p>
  {:else}
    <p>{m.privacy_reads()}</p>
    <p>{m.privacy_nothing_sent()}</p>
    <p>{m.privacy_loads()}</p>
    <p>{m.privacy_host()}</p>
    <p>{m.privacy_microphone()}</p>
  {/if}
  <section>
    <h3>{m.privacy_kept_heading()}</h3>
    <p>{app ? m.privacy_kept_where_app() : m.privacy_kept_where()}</p>
    <ul>
      {#each kept as item, i (i)}
        <li>{item()}</li>
      {/each}
    </ul>
  </section>
  <section>
    <h3>{m.privacy_erase_heading()}</h3>
    <p>{app ? m.privacy_erase_app() : m.privacy_erase()}</p>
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
