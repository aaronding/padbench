<!--
  Every dialog of the screen, the open one chosen by the page's address or its history entry (see
  dialogs.ts), so Back closes it and /about and /privacy open with theirs.
-->
<script lang="ts">
  import { page } from '$app/state';
  import AboutDialog from './AboutDialog.svelte';
  import AdvancedDialog from './AdvancedDialog.svelte';
  import AppDialog from './AppDialog.svelte';
  import { closeDialog, openDialogOf } from './dialogs';
  import FeedbackDialog from './FeedbackDialog.svelte';
  import MotionsDialog from './MotionsDialog.svelte';
  import PrivacyDialog from './PrivacyDialog.svelte';
  import SettingsDialog from './SettingsDialog.svelte';
  import SourcesDialog from './SourcesDialog.svelte';
  import SwitchDialog from './SwitchDialog.svelte';

  const open = $derived(openDialogOf(page));
  const close = () => closeDialog(page);
</script>

<AboutDialog open={open === 'about'} onclose={close} />
<PrivacyDialog open={open === 'privacy'} onclose={close} />
<FeedbackDialog open={open === 'feedback'} onclose={close} />
<SourcesDialog open={open === 'source'} onclose={close} />
<MotionsDialog open={open === 'motions'} onclose={close} />
<AppDialog open={open === 'app'} onclose={close} />
<AdvancedDialog open={open === 'advanced'} onclose={close} />
<SettingsDialog open={open === 'settings'} onclose={close} />
<SwitchDialog open={open === 'switch'} onclose={close} device={page.state.device} />
