// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    /** A dialog opened by shallow routing, with the device it is about, if any, and whether
     * /about or /privacy was opened from the tester, so closing it goes back (see
     * src/lib/ui/dialogs/dialogs.ts); and About or Privacy opened over Help's page, or Help's
     * menu on a phone, so Back closes it there (src/routes/help/+layout.svelte). */
    interface PageState {
      dialog?: import('$lib/ui/dialogs/dialogs').DialogName;
      device?: import('$lib/input/contract').DeviceId;
      fromTester?: boolean;
      overHelp?: import('$lib/ui/dialogs/dialogs').RoutedDialog | 'feedback';
      helpMenu?: boolean;
    }
    // interface Platform {}
  }
}

export {};
