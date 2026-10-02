import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InputSink } from './contract';
import type { PageMessage, WorkerMessage } from './hid/relay';
import { WebHidSource } from './webhid';

// The page's side of the WebHID source: which thread reads, and what it passes on. The reading
// itself is HidReader's, tested in hid/reader.test.ts.

/** A worker the test answers for. */
class FakeWorker {
  static last: FakeWorker | undefined;
  posted: PageMessage[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor(
    readonly url: URL,
    readonly options: WorkerOptions
  ) {
    FakeWorker.last = this;
  }
  postMessage(message: PageMessage) {
    this.posted.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  answer(message: WorkerMessage) {
    this.onmessage?.({ data: message } as MessageEvent<WorkerMessage>);
  }
}

let calls: [string, ...unknown[]][];
let hid: EventTarget & {
  getDevices: () => Promise<unknown[]>;
  requestDevice: ReturnType<typeof vi.fn>;
};

const sink: InputSink = {
  connected: (device) => calls.push(['connected', device.id]),
  changed: (device) => calls.push(['changed', device.id]),
  input: (batch) => calls.push(['input', batch.device]),
  rate: (measurement) => calls.push(['rate', measurement.device]),
  gap: (gap) => calls.push(['gap', gap.device]),
  disconnected: (device) => calls.push(['disconnected', device]),
  status: (kind, status) => calls.push(['status', kind, status])
};

const info = {
  id: 'webhid:0',
  source: 'webhid' as const,
  key: '054c:0ce6',
  bus: 'usb' as const,
  buttons: [],
  axes: [],
  capabilities: { buttonChanges: { kind: 'complete' as const }, reportRate: 'reports' as const }
};
const state = { t: 0, held: [], axes: [], changeCount: 0 };

beforeEach(() => {
  calls = [];
  FakeWorker.last = undefined;
  hid = Object.assign(new EventTarget(), {
    getDevices: async () => [],
    requestDevice: vi.fn(async () => [{ vendorId: 0x054c, productId: 0x0ce6, productName: 'Pad' }])
  });
  vi.stubGlobal('navigator', { hid });
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WebHidSource', () => {
  it('is unavailable where the browser has no WebHID', () => {
    vi.stubGlobal('navigator', {});
    new WebHidSource().start(sink);
    expect(calls).toEqual([['status', 'webhid', 'unavailable']]);
    expect(FakeWorker.last).toBeUndefined();
  });

  it('reads in a worker, telling it the page’s time origin, and passes its calls on', () => {
    new WebHidSource().start(sink);
    const worker = FakeWorker.last!;
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.url.pathname).toMatch(/hid\/worker\.ts$/);
    expect(worker.posted).toEqual([
      { kind: 'start', timeOrigin: performance.timeOrigin, firstId: 0 }
    ]);

    worker.answer({ kind: 'status', status: 'live' });
    worker.answer({ kind: 'connected', device: info, state });
    expect(calls).toEqual([
      ['status', 'webhid', 'live'],
      ['connected', 'webhid:0']
    ]);
  });

  it('reads on the page when the worker has no WebHID', async () => {
    new WebHidSource().start(sink);
    FakeWorker.last!.answer({ kind: 'no_webhid' });
    expect(FakeWorker.last!.terminated).toBe(true);
    await Promise.resolve();
    expect(calls).toEqual([
      ['status', 'webhid', 'starting'],
      ['status', 'webhid', 'live']
    ]);
  });

  it('reads on the page when there are no workers at all', () => {
    vi.stubGlobal('Worker', undefined);
    new WebHidSource().start(sink);
    expect(calls).toEqual([['status', 'webhid', 'starting']]);
  });

  it('disconnects what a failed worker had delivered, then reads on the page', () => {
    new WebHidSource().start(sink);
    const worker = FakeWorker.last!;
    worker.answer({ kind: 'connected', device: info, state });
    worker.answer({ kind: 'connected', device: { ...info, id: 'webhid:1' }, state });
    worker.answer({ kind: 'disconnected', device: 'webhid:1', t: 5 });
    worker.onerror!(new Event('error'));
    expect(worker.terminated).toBe(true);
    expect(calls).toEqual([
      ['connected', 'webhid:0'],
      ['connected', 'webhid:1'],
      ['disconnected', 'webhid:1'],
      ['disconnected', 'webhid:0'],
      ['status', 'webhid', 'starting']
    ]);
    // Nothing more from the old worker gets through.
    worker.answer({ kind: 'connected', device: { ...info, id: 'webhid:2' }, state });
    expect(calls).toHaveLength(5);
  });

  it('numbers the page’s devices past the worker’s when it takes over from a failed one', async () => {
    // One approved controller with no decoder, which the page reader declares as it opens.
    const pad = Object.assign(new EventTarget(), {
      opened: false,
      vendorId: 0x1234,
      productId: 0x5678,
      productName: 'Pad',
      collections: [{ usagePage: 1, usage: 5, inputReports: [] }],
      open: async () => {}
    });
    hid.getDevices = async () => [pad];
    new WebHidSource().start(sink);
    const worker = FakeWorker.last!;
    worker.answer({ kind: 'connected', device: { ...info, id: 'webhid:3' }, state });
    worker.onerror!(new Event('error'));
    await new Promise((done) => setTimeout(done));
    expect(calls.filter((call) => call[0] === 'connected')).toEqual([
      ['connected', 'webhid:3'],
      ['connected', 'webhid:4']
    ]);
  });

  it('starts a new worker for a model it forgot, approved again, and stays live meanwhile', async () => {
    const dualSense = { vendor: 0x054c, product: 0x0ce6, name: 'DualSense Wireless Controller' };
    const approved = (vendorId: number, productId: number, productName: string) => [
      { vendorId, productId, productName }
    ];
    const source = new WebHidSource();
    source.start(sink);
    const first = FakeWorker.last!;
    first.answer({ kind: 'status', status: 'live' });
    first.answer({ kind: 'connected', device: { ...info, ...dualSense }, state });
    first.answer({ kind: 'connected', device: { ...info, id: 'webhid:1' }, state });
    source.forget('webhid:0');
    first.answer({ kind: 'disconnected', device: 'webhid:0', t: 5 });

    // Another model approved: the worker can open it, so it only looks again.
    hid.requestDevice.mockResolvedValueOnce(approved(0x2345, 0x6789, 'Other Pad'));
    await source.request([]);
    expect(FakeWorker.last).toBe(first);
    expect(first.posted.at(-1)).toEqual({ kind: 'rescan' });

    // The forgotten model approved again: a new worker, numbering past the old one's ids.
    hid.requestDevice.mockResolvedValueOnce(
      approved(0x054c, 0x0ce6, 'DualSense Wireless Controller')
    );
    calls = [];
    await source.request([]);
    expect(first.terminated).toBe(true);
    const second = FakeWorker.last!;
    expect(second).not.toBe(first);
    expect(second.posted).toEqual([
      { kind: 'start', timeOrigin: performance.timeOrigin, firstId: 2 }
    ]);
    // The old worker's other pad is disconnected; the source never shows as starting again.
    second.answer({ kind: 'status', status: 'starting' });
    second.answer({ kind: 'status', status: 'live' });
    expect(calls).toEqual([
      ['disconnected', 'webhid:1'],
      ['status', 'webhid', 'live']
    ]);

    // The new worker has forgotten nothing, so the same model approved again only looks again.
    hid.requestDevice.mockResolvedValueOnce(
      approved(0x054c, 0x0ce6, 'DualSense Wireless Controller')
    );
    await source.request([]);
    expect(FakeWorker.last).toBe(second);
    expect(second.posted.at(-1)).toEqual({ kind: 'rescan' });
  });

  it('asks the picker with the filters given, then has the worker look again', async () => {
    const source = new WebHidSource();
    source.start(sink);
    const filters = [{ vendorId: 0x054c, productId: 0x0ce6 }];
    expect(await source.request(filters)).toBe(1);
    expect(hid.requestDevice).toHaveBeenCalledWith({ filters });
    expect(FakeWorker.last!.posted.at(-1)).toEqual({ kind: 'rescan' });

    // Nothing approved: nothing to look for.
    hid.requestDevice.mockResolvedValueOnce([]);
    expect(await source.request(filters)).toBe(0);
    expect(FakeWorker.last!.posted).toHaveLength(2);
  });

  it('knows whether any controller is approved, before a click asks', async () => {
    const dualSense = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: 'DualSense Wireless Controller',
      collections: [{ usagePage: 1, usage: 5 }]
    };
    // A keyboard's interface, which Chrome's approval of a device can cover, is no controller.
    const keyboard = { ...dualSense, vendorId: 0x046d, collections: [{ usagePage: 1, usage: 6 }] };
    let approved: unknown[] = [keyboard];
    hid.getDevices = async () => approved;
    const source = new WebHidSource();
    source.start(sink);
    await Promise.resolve();
    expect(source.approved).toBe(false);

    // Approved in the picker: known once the request resolves.
    hid.requestDevice.mockImplementationOnce(async () => {
      approved = [keyboard, dualSense];
      return [dualSense];
    });
    await source.request([]);
    expect(source.approved).toBe(true);

    // Forgotten in the worker, which says when it is done.
    source.forget('webhid:0');
    approved = [keyboard];
    FakeWorker.last!.answer({ kind: 'forgotten', device: 'webhid:0' });
    await new Promise((done) => setTimeout(done));
    expect(source.approved).toBe(false);
  });

  it('passes forget on to the worker', () => {
    const source = new WebHidSource();
    source.start(sink);
    source.forget('webhid:0');
    expect(FakeWorker.last!.posted.slice(1)).toEqual([{ kind: 'forget', device: 'webhid:0' }]);
  });

  it('asks the worker to switch a pad to its full report, and takes its answer, or none in time as not switched', async () => {
    vi.useFakeTimers();
    try {
      const source = new WebHidSource();
      source.start(sink);
      const worker = FakeWorker.last!;
      const first = source.enhance('webhid:0');
      const second = source.enhance('webhid:1');
      const asked = worker.posted.slice(1) as Extract<PageMessage, { kind: 'enhance' }>[];
      expect(asked).toEqual([
        { kind: 'enhance', req: expect.any(Number), device: 'webhid:0' },
        { kind: 'enhance', req: expect.any(Number), device: 'webhid:1' }
      ]);
      const after = { kind: 'feature', id: 0x05 } as const;
      worker.answer({ kind: 'switched', req: asked[0].req, result: { full: true, after } });
      expect(await first).toEqual({ full: true, after });
      // Each step of the switch may take two seconds.
      await vi.advanceTimersByTimeAsync(7999);
      let late: unknown;
      void second.then((result) => (late = result));
      await vi.advanceTimersByTimeAsync(0);
      expect(late).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(await second).toEqual({ full: false });
      expect(calls).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the worker stop its pads and end itself when stopped, and disconnects every device it had', () => {
    const source = new WebHidSource();
    source.start(sink);
    const worker = FakeWorker.last!;
    worker.answer({ kind: 'connected', device: info, state });
    source.stop();
    // Not ended at once, so it can stop a rumble going on before it closes the pad.
    expect(worker.posted.at(-1)).toEqual({ kind: 'stop' });
    expect(worker.terminated).toBe(false);
    expect(worker.onmessage).toBeNull();
    expect(calls.at(-1)).toEqual(['disconnected', 'webhid:0']);
  });

  it('asks the worker to write, and takes each answer by its request, or none in time as refused', async () => {
    vi.useFakeTimers();
    try {
      const source = new WebHidSource();
      source.start(sink);
      const worker = FakeWorker.last!;
      const first = source.rumble('webhid:0', 0.8, 0.6, 500);
      const second = source.rumble('webhid:1', 1, 0, 250);
      const third = source.rumble('webhid:0', 0.5, 0.5, 500);
      const asked = worker.posted.slice(1) as Extract<PageMessage, { kind: 'rumble' }>[];
      expect(asked).toEqual([
        {
          kind: 'rumble',
          req: expect.any(Number),
          device: 'webhid:0',
          strong: 0.8,
          weak: 0.6,
          durationMs: 500
        },
        {
          kind: 'rumble',
          req: expect.any(Number),
          device: 'webhid:1',
          strong: 1,
          weak: 0,
          durationMs: 250
        },
        {
          kind: 'rumble',
          req: expect.any(Number),
          device: 'webhid:0',
          strong: 0.5,
          weak: 0.5,
          durationMs: 500
        }
      ]);
      expect(new Set(asked.map((m) => m.req)).size).toBe(3);
      // Answered out of order, and once more for a request already answered.
      worker.answer({ kind: 'wrote', req: asked[1].req, ok: false });
      worker.answer({ kind: 'wrote', req: asked[0].req, ok: true });
      worker.answer({ kind: 'wrote', req: asked[0].req, ok: false });
      expect(await first).toBe(true);
      expect(await second).toBe(false);
      await vi.advanceTimersByTimeAsync(1999);
      let late: boolean | undefined;
      void third.then((ok) => (late = ok));
      await vi.advanceTimersByTimeAsync(0);
      expect(late).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(await third).toBe(false);
      // Answers are not input: nothing reached the sink.
      expect(calls).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
