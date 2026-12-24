// The tester's later parts (docs/plan.md, Performance): what only a pad shows; every dialog but
// the games, each of which loads as its dialog first opens (Dialogs.svelte), About and Privacy
// among them, which their own pages carry too; and SDL_GameControllerDB's mappings and the guess,
// which name a pad no curated map names (guesses.svelte.ts), and which of the notices about the
// pad shown are due (screen/pad-notices.ts), which only a pad needs.
// The build puts them in a chunk of their own, with their styles, so the first paint waits only on
// what the landing shows. Nothing imports this file but later.svelte.ts, by import(), since a
// static import of any part here would bring it back into the page's own files.

export { guesses } from './guesses.svelte';
export { laterNotices } from './screen/pad-notices';

export { default as ButtonsCard } from './ButtonsCard.svelte';
export { default as ControllerDetails } from './ControllerDetails.svelte';
export { default as DirectionsCard } from './DirectionsCard.svelte';
export { default as Explanation } from './Explanation.svelte';
export { default as FrequencyNote } from './FrequencyNote.svelte';
export { default as GamesCard } from './GamesCard.svelte';
export { default as Leverless } from './pad/Leverless.svelte';
export { default as LeverlessDirections } from './LeverlessDirections.svelte';
export { default as LightPanel } from './LightPanel.svelte';
export { default as LivePad } from './LivePad.svelte';
export { default as MotionCard } from './MotionCard.svelte';
export { default as MotorTest } from './MotorTest.svelte';
export { default as NintendoPad } from './pad/NintendoPad.svelte';
export { default as PadSetup } from './PadSetup.svelte';
export { default as PadStatus } from './PadStatus.svelte';
export { default as PanelSource } from './PanelSource.svelte';
export { default as PressTimes } from './PressTimes.svelte';
export { default as RateCard } from './RateCard.svelte';
export { default as RecordingDetails } from './RecordingDetails.svelte';
export { default as SocdCard } from './SocdCard.svelte';
export { default as SonyPad } from './pad/SonyPad.svelte';
export { default as SticksCard } from './SticksCard.svelte';
export { default as SwitchLightPanel } from './SwitchLightPanel.svelte';
export { default as TriggerMeters } from './TriggerMeters.svelte';
export { default as TriggersCard } from './TriggersCard.svelte';
export { default as TriggerTest } from './TriggerTest.svelte';
export { default as XboxPad } from './pad/XboxPad.svelte';

export { default as AboutDialog } from './dialogs/AboutDialog.svelte';
export { default as AppDialog } from './dialogs/AppDialog.svelte';
export { default as CheckDialog } from './dialogs/CheckDialog.svelte';
export { default as FeedbackDialog } from './dialogs/FeedbackDialog.svelte';
export { default as GuessDialog } from './dialogs/GuessDialog.svelte';
export { default as PrivacyDialog } from './dialogs/PrivacyDialog.svelte';
export { default as SocdDialog } from './dialogs/SocdDialog.svelte';
export { default as SourcesDialog } from './dialogs/SourcesDialog.svelte';
export { default as SwitchDialog } from './dialogs/SwitchDialog.svelte';
export { default as WebHidDialog } from './dialogs/WebHidDialog.svelte';

export { default as OtherNotice } from './screen/OtherNotice.svelte';
export { default as PadName } from './screen/PadName.svelte';
export { default as PadNotice } from './screen/PadNotice.svelte';
export { default as PadTools } from './screen/PadTools.svelte';
