import { describe, expect, it } from 'vitest';
import type { DeviceInfo, InputSink } from '../contract';
import { deliver, postingSink, type WorkerMessage } from './relay';

function recorder(calls: unknown[][]): InputSink {
  return {
    connected: (...args) => calls.push(['connected', ...args]),
    changed: (...args) => calls.push(['changed', ...args]),
    input: (...args) => calls.push(['input', ...args]),
    rate: (...args) => calls.push(['rate', ...args]),
    gap: (...args) => calls.push(['gap', ...args]),
    disconnected: (...args) => calls.push(['disconnected', ...args]),
    status: (...args) => calls.push(['status', ...args])
  };
}

const info: DeviceInfo = {
  id: 'webhid:0',
  source: 'webhid',
  key: '054c:0ce6',
  bus: 'usb',
  buttons: [],
  axes: [],
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'reports' }
};

describe('the worker relay', () => {
  it('makes on the page every call the worker’s reader made, in order', () => {
    const posted: [WorkerMessage, Transferable[]][] = [];
    const worker = postingSink((message, transfer) => posted.push([message, transfer]));
    const state = { t: 1, held: [], axes: [], changeCount: 0 };
    const report = { t: 3, id: 1, data: new DataView(new ArrayBuffer(4)) };
    const batch = { device: info.id, firstChange: 0, buttons: [], axes: [], reports: [report] };
    const measurement = {
      device: info.id,
      t: 4,
      hz: 250,
      kind: 'reports' as const,
      windowUs: 1_000_000
    };

    worker.status('webhid', 'live');
    worker.connected(info, state);
    worker.changed(info, state);
    worker.input(batch);
    worker.rate(measurement);
    worker.gap({ device: info.id, from: 1, to: 2, lost: 'all' });
    worker.disconnected(info.id, 5);
    // Gone silent, with the id its next report will come under.
    worker.disconnected('webhid:1', 6, 'webhid:2');

    const calls: unknown[][] = [];
    for (const [message] of posted) deliver(message, recorder(calls));
    expect(calls).toEqual([
      ['status', 'webhid', 'live'],
      ['connected', info, state],
      ['changed', info, state],
      ['input', batch],
      ['rate', measurement],
      ['gap', { device: info.id, from: 1, to: 2, lost: 'all' }],
      ['disconnected', info.id, 5],
      ['disconnected', 'webhid:1', 6, 'webhid:2']
    ]);
  });

  it('transfers each raw report’s buffer once, rather than copying it', () => {
    const posted: Transferable[][] = [];
    const worker = postingSink((_message, transfer) => posted.push(transfer));
    const shared = new ArrayBuffer(8);
    const own = new ArrayBuffer(4);
    worker.input({
      device: info.id,
      firstChange: 0,
      buttons: [],
      axes: [],
      reports: [
        { t: 1, id: 1, data: new DataView(shared, 0, 4) },
        { t: 2, id: 1, data: new DataView(shared, 4, 4) },
        { t: 3, id: 1, data: new DataView(own) }
      ]
    });
    worker.input({ device: info.id, firstChange: 0, buttons: [], axes: [] });
    expect(posted).toEqual([[shared, own], []]);
  });
});
