<!--
  Every dialog of the screen, the open one chosen by the page's address or its history entry (see
  dialogs.ts), so Back closes it and /about and /privacy open with theirs. About and Privacy are
  the page's own, since /about and /privacy are prerendered with them open; the others come with
  the tester's later parts (later.svelte.ts), once the page has painted, and one opened before
  they are in opens as they arrive.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { laterParts, loadLater } from '../later.svelte';
  import AboutDialog from './AboutDialog.svelte';
  import { ROUTED, closeDialog, openDialogOf } from './dialogs';
  import PrivacyDialog from './PrivacyDialog.svelte';

  const open = $derived(openDialogOf(page));
  const close = () => closeDialog(page);
  const parts = $derived(laterParts());

  // Should the load after the first paint have failed, a dialog opened tries it again.
  $effect(() => {
    if (open !== undefined && !(ROUTED as readonly string[]).includes(open)) void loadLater();
  });
</script>

<AboutDialog open={open === 'about'} onclose={close} />
<PrivacyDialog open={open === 'privacy'} onclose={close} />
{#if parts}
  <parts.FeedbackDialog open={open === 'feedback'} onclose={close} />
  <parts.SourcesDialog open={open === 'source'} onclose={close} />
  <parts.MotionTestDialog
    open={open === 'motion-test'}
    onclose={close}
    device={page.state.device}
  />
  <parts.DodgeTestDialog open={open === 'dodge-test'} onclose={close} device={page.state.device} />
  <parts.AppDialog open={open === 'app'} onclose={close} />
  <parts.WebHidDialog open={open === 'webhid'} onclose={close} />
  <parts.SettingsDialog open={open === 'settings'} onclose={close} />
  <parts.SwitchDialog open={open === 'switch'} onclose={close} device={page.state.device} />
{/if}
