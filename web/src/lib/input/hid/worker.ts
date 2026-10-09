// The WebHID worker: runs the reader off the page, so a busy page delays neither the reports nor
// their times. It answers `no_webhid` when this browser's workers have no WebHID, and the page
// then reads on its own thread instead. Its WebUSB, which Chromium's workers have too, sets up the
// pads that send nothing until they are, and the page hears how each setup stands.

import { HidReader, type SwitchResult } from './reader';
import { carryOut, postingSink, type PageMessage, type WorkerMessage } from './relay';
import type { HID } from './webhid-types';
import type { USB } from './webusb-types';

// A dedicated worker's global scope, as far as this file needs it; TypeScript's DOM library
// types `self` as a window.
const scope = self as unknown as {
  navigator: { hid?: HID; usb?: USB };
  onmessage: ((event: MessageEvent<PageMessage>) => void) | null;
  postMessage(message: WorkerMessage, transfer: Transferable[]): void;
  close(): void;
};

let reader: HidReader | undefined;

scope.onmessage = ({ data: message }) => {
  switch (message.kind) {
    case 'start': {
      const hid = scope.navigator.hid;
      if (!hid) {
        scope.postMessage({ kind: 'no_webhid' }, []);
        return;
      }
      const sink = postingSink((m, transfer) => scope.postMessage(m, transfer));
      // Page time is this worker's time plus how much later its clock started than the page's.
      reader = new HidReader(hid, sink, {
        offsetMs: performance.timeOrigin - message.timeOrigin,
        firstId: message.firstId,
        usb: scope.navigator.usb,
        onSetup: (device, state) => scope.postMessage({ kind: 'setup', device, state }, [])
      });
      reader.start();
      return;
    }
    case 'rescan':
      return reader?.rescan();
    case 'set-up':
      return reader?.setUp();
    case 'forget': {
      const { device } = message;
      const said = () => scope.postMessage({ kind: 'forgotten', device }, []);
      return void reader?.forget(device).then(said, said);
    }
    case 'enhance': {
      const answer = (result: SwitchResult) =>
        scope.postMessage({ kind: 'switched', req: message.req, result }, []);
      if (!reader) return answer({ full: false });
      return void reader.enhance(message.device).then(answer, () => answer({ full: false }));
    }
    case 'rumble':
    case 'lights':
    case 'triggers':
    case 'tone':
    case 'hand-back': {
      const answer = (ok: boolean) =>
        scope.postMessage({ kind: 'wrote', req: message.req, ok }, []);
      if (!reader) return answer(false);
      return void carryOut(reader, message).then(answer, () => answer(false));
    }
    case 'stop': {
      // The page has let go of this worker: it ends itself once its pads are closed, after it has
      // put back what padbench set on them.
      const stopping = reader?.stop();
      reader = undefined;
      return void Promise.resolve(stopping).then(() => scope.close());
    }
    default: {
      // Every message the page sends is answered above: one added to PageMessage and left out
      // here does not compile, so a write never goes unanswered.
      const unanswered: never = message;
      return unanswered;
    }
  }
};
