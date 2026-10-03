<!--
  Every dialog of the screen, the open one chosen by the page's address or its history entry (see
  dialogs.ts), so Back closes it and /about and /privacy open with theirs.
-->
<script lang="ts">
  import { page } from '$app/state';
  import AboutDialog from './AboutDialog.svelte';
  import WebHidDialog from './WebHidDialog.svelte';
  import AppDialog from './AppDialog.svelte';
  import { closeDialog, openDialogOf } from './dialogs';
  import DodgeTestDialog from './DodgeTestDialog.svelte';
  import FeedbackDialog from './FeedbackDialog.svelte';
  import MotionTestDialog from './MotionTestDialog.svelte';
  import OpenWorldTestDialog from './OpenWorldTestDialog.svelte';
  import PrivacyDialog from './PrivacyDialog.svelte';
  import RacingTestDialog from './RacingTestDialog.svelte';
  import RhythmTestDialog from './RhythmTestDialog.svelte';
  import SettingsDialog from './SettingsDialog.svelte';
  import ShooterTestDialog from './ShooterTestDialog.svelte';
  import SourcesDialog from './SourcesDialog.svelte';
  import SwitchDialog from './SwitchDialog.svelte';

  const open = $derived(openDialogOf(page));
  const close = () => closeDialog(page);
</script>

<AboutDialog open={open === 'about'} onclose={close} />
<PrivacyDialog open={open === 'privacy'} onclose={close} />
<FeedbackDialog open={open === 'feedback'} onclose={close} />
<SourcesDialog open={open === 'source'} onclose={close} />
<MotionTestDialog open={open === 'motion-test'} onclose={close} device={page.state.device} />
<ShooterTestDialog open={open === 'shooter-test'} onclose={close} device={page.state.device} />
<RacingTestDialog open={open === 'racing-test'} onclose={close} device={page.state.device} />
<OpenWorldTestDialog open={open === 'openworld-test'} onclose={close} device={page.state.device} />
<RhythmTestDialog open={open === 'rhythm-test'} onclose={close} device={page.state.device} />
<DodgeTestDialog open={open === 'dodge-test'} onclose={close} device={page.state.device} />
<AppDialog open={open === 'app'} onclose={close} />
<WebHidDialog open={open === 'webhid'} onclose={close} />
<SettingsDialog open={open === 'settings'} onclose={close} />
<SwitchDialog open={open === 'switch'} onclose={close} device={page.state.device} />
