// The WebHID worker: runs the reader off the page, so a busy page delays neither the reports nor
// their times. It answers `no_webhid` when this browser's workers have no WebHID, and the page
// then reads on its own thread instead.

import { HidReader } from './reader';
import { postingSink, type PageMessage, type WorkerMessage } from './relay';
import type { HID } from './webhid-types';

// A dedicated worker's global scope, as far as this file needs it; TypeScript's DOM library
// types `self` as a window.
const scope = self as unknown as {
  navigator: { hid?: HID };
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
        firstId: message.firstId
      });
      reader.start();
      return;
    }
    case 'rescan':
      return reader?.rescan();
    case 'forget': {
      const { device } = message;
      const said = () => scope.postMessage({ kind: 'forgotten', device }, []);
      return void reader?.forget(device).then(said, said);
    }
    case 'enhance':
      return void reader?.enhance(message.device);
    case 'rumble': {
      const { req, device, strong, weak, durationMs } = message;
      const answer = (ok: boolean) => scope.postMessage({ kind: 'rumbled', req, ok }, []);
      if (!reader) return answer(false);
      return void reader.rumble(device, strong, weak, durationMs).then(answer, () => answer(false));
    }
    case 'stop': {
      // The page has let go of this worker: it ends itself once its pads are closed, after the
      // stop of any rumble going on.
      const stopping = reader?.stop();
      reader = undefined;
      return void Promise.resolve(stopping).then(() => scope.close());
    }
  }
};
