<!--
  Privacy (docs/plan.md, Privacy), also at padbench.com/privacy, in a few short lines saying only
  what applies where it is read: that nothing leaves the device unless someone sends it, and that
  feedback goes only when sent; on the website, for now, the controllers it records for testing,
  what the page loads, what Cloudflare sees, and when and why the microphone is asked for,
  and in the app that it loads nothing, its update check and Microsoft's WebView2, which are not
  PadBench's; and what is kept on the device, grouped as the player knows it, where it is kept and
  how to erase all of it. The page is prerendered as the website's, and the app's shows once it
  runs, which in the app is before the dialog can open.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { inApp } from '../screen/window';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    primary = false
  }: { open: boolean; onclose: () => void; primary?: boolean } = $props();

  /** Inside the app, rather than on the website. */
  let app = $state(false);
  onMount(() => (app = inApp()));

  const kept = $derived(
    app
      ? [m.privacy_kept_settings, m.privacy_kept_controllers_app]
      : [m.privacy_kept_settings, m.privacy_kept_controllers, m.privacy_kept_browser]
  );
</script>

<Dialog
  {open}
  {onclose}
  {primary}
  name="privacy"
  title={m.privacy_title()}
  address="padbench.com/privacy"
  wide
>
  <p class="lead">{m.privacy_lead()}</p>
  {#if app}
    <p>{m.privacy_reads_app()}</p>
    <p>{m.privacy_feedback()}</p>
    <p>{m.privacy_loads_app()}</p>
    <p>{m.privacy_updates()}</p>
    <p>{m.privacy_webview()}</p>
  {:else}
    <p>{m.privacy_reads()}</p>
    <p>{m.privacy_feedback()}</p>
    <p>{m.privacy_seen()}</p>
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
