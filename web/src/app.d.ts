// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    /** A dialog opened by shallow routing, with the device it is about, if any, and whether
     * /about or /privacy was opened from the tester, so closing it goes back (see
     * src/lib/ui/dialogs/dialogs.ts). */
    interface PageState {
      dialog?: import('$lib/ui/dialogs/dialogs').ShallowDialog;
      device?: import('$lib/input/contract').DeviceId;
      fromTester?: boolean;
    }
    // interface Platform {}
  }
}

export {};
