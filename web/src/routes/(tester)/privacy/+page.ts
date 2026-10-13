// Privacy's dialog comes with its own page (docs/plan.md, Performance): /privacy is prerendered
// with it open, so this page's first paint carries it, and the tester's home page, which only links
// here, loads it with its later parts instead (Dialogs.svelte).
import PrivacyDialog from '$lib/ui/dialogs/PrivacyDialog.svelte';

export const load = () => ({ privacy: PrivacyDialog });
