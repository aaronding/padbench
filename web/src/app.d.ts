// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    /** A dialog opened by shallow routing, and whether /about or /privacy was opened from the
     * tester, so closing it goes back (see src/lib/ui/screen/dialogs.ts). */
    interface PageState {
      dialog?: import('$lib/ui/dialogs/dialogs').ShallowDialog;
      fromTester?: boolean;
    }
    // interface Platform {}
  }
}

export {};
