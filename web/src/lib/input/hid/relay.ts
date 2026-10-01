// What passes between the page and the WebHID worker. The worker's reader feeds a sink that
// posts each call; the page delivers each message to its own sink, so the page sees exactly the
// calls the reader made. Raw reports' buffers are transferred, not copied.

import type {
  DeviceId,
  DeviceInfo,
  DeviceState,
  InputBatch,
  InputGap,
  InputSink,
  Micros,
  RateMeasurement,
  SourceStatus
} from '../contract';

/** From the worker to the page: a sink call, that its workers have no WebHID, whether the pad
 * took a rumble the page asked for by `req`, or that a device the page asked it to forget is
 * forgotten. */
export type WorkerMessage =
  | { kind: 'connected' | 'changed'; device: DeviceInfo; state: DeviceState }
  | { kind: 'input'; batch: InputBatch }
  | { kind: 'rate'; measurement: RateMeasurement }
  | { kind: 'gap'; gap: InputGap }
  | { kind: 'disconnected'; device: DeviceId; t: Micros }
  | { kind: 'status'; status: SourceStatus }
  | { kind: 'no_webhid' }
  | { kind: 'rumbled'; req: number; ok: boolean }
  | { kind: 'forgotten'; device: DeviceId };

/** From the page to the worker. `start` carries the page's time origin, for converting times,
 * and the first device id the worker may use; `rumble` a number the answer carries back. */
export type PageMessage =
  | { kind: 'start'; timeOrigin: number; firstId: number }
  | { kind: 'rescan' | 'stop' }
  | { kind: 'forget' | 'enhance'; device: DeviceId }
  | {
      kind: 'rumble';
      req: number;
      device: DeviceId;
      strong: number;
      weak: number;
      durationMs: number;
    };

/** A sink that posts every call as a message, transferring raw reports' buffers. */
export function postingSink(
  post: (message: WorkerMessage, transfer: Transferable[]) => void
): InputSink {
  return {
    connected: (device, state) => post({ kind: 'connected', device, state }, []),
    changed: (device, state) => post({ kind: 'changed', device, state }, []),
    input: (batch) => {
      // Each report's bytes are their own buffer; a set, since a buffer listed twice throws.
      const buffers = new Set<ArrayBuffer>();
      for (const report of batch.reports ?? []) buffers.add(report.data.buffer as ArrayBuffer);
      post({ kind: 'input', batch }, [...buffers]);
    },
    rate: (measurement) => post({ kind: 'rate', measurement }, []),
    gap: (gap) => post({ kind: 'gap', gap }, []),
    disconnected: (device, t) => post({ kind: 'disconnected', device, t }, []),
    status: (_kind, status) => post({ kind: 'status', status }, [])
  };
}

/** Makes on `sink` the call a message stands for. */
export function deliver(message: WorkerMessage, sink: InputSink): void {
  switch (message.kind) {
    case 'connected':
      return sink.connected(message.device, message.state);
    case 'changed':
      return sink.changed(message.device, message.state);
    case 'input':
      return sink.input(message.batch);
    case 'rate':
      return sink.rate(message.measurement);
    case 'gap':
      return sink.gap(message.gap);
    case 'disconnected':
      return sink.disconnected(message.device, message.t);
    case 'status':
      return sink.status('webhid', message.status);
    case 'no_webhid':
    case 'rumbled':
    case 'forgotten':
      return;
  }
}
