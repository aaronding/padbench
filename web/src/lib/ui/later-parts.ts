// The tester's later parts (docs/plan.md, Performance): what only a pad shows, and every dialog but
// About, Privacy and the games, each of which loads as its dialog first opens (Dialogs.svelte).
// The build puts them in a chunk of their own, with their styles, so the first paint waits only on
// what the landing shows. Nothing imports this file but later.svelte.ts, by import(), since a
// static import of any part here would bring it back into the page's own files.

// JetBrains Mono, for figures, ids and small labels: needed in full only once a pad shows, so it
// comes after the first paint, which the landing's few labels in it take in the system's own
// monospace until it arrives.
import '@fontsource-variable/jetbrains-mono/wght.css';

export { default as ButtonsCard } from './ButtonsCard.svelte';
export { default as ControllerDetails } from './ControllerDetails.svelte';
export { default as FrequencyNote } from './FrequencyNote.svelte';
export { default as LightPanel } from './LightPanel.svelte';
export { default as LivePad } from './LivePad.svelte';
export { default as MotionCard } from './MotionCard.svelte';
export { default as MotorTest } from './MotorTest.svelte';
export { default as PadStatus } from './PadStatus.svelte';
export { default as PanelSource } from './PanelSource.svelte';
export { default as PressTimes } from './PressTimes.svelte';
export { default as RateCard } from './RateCard.svelte';
export { default as RecordingDetails } from './RecordingDetails.svelte';
export { default as SocdCard } from './SocdCard.svelte';
export { default as SticksCard } from './SticksCard.svelte';
export { default as SwitchLightPanel } from './SwitchLightPanel.svelte';
export { default as TriggerMeters } from './TriggerMeters.svelte';
export { default as TriggerTest } from './TriggerTest.svelte';

export { default as AppDialog } from './dialogs/AppDialog.svelte';
export { default as CheckDialog } from './dialogs/CheckDialog.svelte';
export { default as FeedbackDialog } from './dialogs/FeedbackDialog.svelte';
export { default as SettingsDialog } from './dialogs/SettingsDialog.svelte';
export { default as SocdDialog } from './dialogs/SocdDialog.svelte';
export { default as SourcesDialog } from './dialogs/SourcesDialog.svelte';
export { default as SwitchDialog } from './dialogs/SwitchDialog.svelte';
export { default as WebHidDialog } from './dialogs/WebHidDialog.svelte';

export { default as PadName } from './screen/PadName.svelte';
export { default as PadTools } from './screen/PadTools.svelte';
