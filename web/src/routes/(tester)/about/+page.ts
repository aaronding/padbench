// About's dialog comes with its own page (docs/plan.md, Performance): /about is prerendered with it
// open, so this page's first paint carries it, and the tester's home page, which only links here,
// loads it with its later parts instead (Dialogs.svelte).
import AboutDialog from '$lib/ui/dialogs/AboutDialog.svelte';

export const load = () => ({ about: AboutDialog });
