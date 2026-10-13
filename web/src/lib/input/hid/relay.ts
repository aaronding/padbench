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
import type { ToneSide } from './formats';
import type { HidReader, SwitchResult } from './reader';
import type { SetupState } from './switch2-setup';

/** From the worker to the page: a sink call, that its workers have no WebHID, whether the pad
 * took a write the page asked for by `req`, how a switch to its full report went, that a device
 * the page asked it to forget is forgotten, or how a pad's setup through WebUSB stands, none once
 * the pad is gone. */
export type WorkerMessage =
  | { kind: 'connected' | 'changed'; device: DeviceInfo; state: DeviceState }
  | { kind: 'input'; batch: InputBatch }
  | { kind: 'rate'; measurement: RateMeasurement }
  | { kind: 'gap'; gap: InputGap }
  | { kind: 'disconnected'; device: DeviceId; t: Micros; next?: DeviceId }
  | { kind: 'status'; status: SourceStatus }
  | { kind: 'no_webhid' }
  | { kind: 'wrote'; req: number; ok: boolean }
  | { kind: 'switched'; req: number; result: SwitchResult }
  | { kind: 'forgotten'; device: DeviceId }
  | { kind: 'setup'; device: DeviceId; state: SetupState | undefined };

/** From the page to the worker. `start` carries the page's time origin, for converting times,
 * and the first device id the worker may use; each write, and each switch to a full report, a
 * number the answer carries back. `set-up` sets up again the pads waiting for a setup through
 * WebUSB, once its picker approved one or the player asks again. */
export type PageMessage =
  | { kind: 'start'; timeOrigin: number; firstId: number }
  | { kind: 'rescan' | 'stop' | 'set-up' }
  | { kind: 'forget'; device: DeviceId }
  | { kind: 'enhance'; req: number; device: DeviceId }
  | {
      kind: 'rumble';
      req: number;
      device: DeviceId;
      strong: number;
      weak: number;
      durationMs: number;
    }
  | {
      kind: 'lights';
      req: number;
      device: DeviceId;
      light?: readonly [number, number, number];
      players?: number;
      flashing?: number;
      home?: number;
    }
  | { kind: 'triggers'; req: number; device: DeviceId; left?: Uint8Array; right?: Uint8Array }
  | {
      kind: 'tone';
      req: number;
      device: DeviceId;
      side: ToneSide;
      hz: number;
      amplitude: number;
      durationMs: number;
    }
  | { kind: 'hand-back'; req: number; device: DeviceId };

/** A write the page asks the reader for, before it is given the number its answer carries back. */
export type Write = Unnumbered<
  Extract<PageMessage, { kind: 'rumble' | 'lights' | 'triggers' | 'tone' | 'hand-back' }>
>;
type Unnumbered<T> = T extends unknown ? Omit<T, 'req'> : never;

/** Carries out a write, in the worker or on the page, and resolves with whether the pad took it. */
export function carryOut(reader: HidReader, write: Write): Promise<boolean> {
  switch (write.kind) {
    case 'rumble':
      return reader.rumble(write.device, write.strong, write.weak, write.durationMs);
    case 'lights':
      return reader.setLights(write.device, write);
    case 'triggers':
      return reader.setTriggers(write.device, write);
    case 'tone':
      return reader.tone(write.device, write.side, write.hz, write.amplitude, write.durationMs);
    case 'hand-back':
      return reader.handBack(write.device);
  }
}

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
    disconnected: (device, t, next) =>
      post({ kind: 'disconnected', device, t, ...(next !== undefined && { next }) }, []),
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
    case 'disconnected': {
      const { device, t, next } = message;
      return next === undefined ? sink.disconnected(device, t) : sink.disconnected(device, t, next);
    }
    case 'status':
      return sink.status('webhid', message.status);
    case 'no_webhid':
    case 'wrote':
    case 'switched':
    case 'forgotten':
    case 'setup':
      return;
  }
}
