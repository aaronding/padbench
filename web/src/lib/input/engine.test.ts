import { readFileSync } from 'node:fs';
import type { Channel } from '@tauri-apps/api/core';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLOCK_ROUND_TRIPS,
  ENGINE_ATTACH,
  ENGINE_SEND,
  type ClockCommand,
  type DeviceInfo,
  type DeviceState,
  type HostEvent,
  type InputBatch,
  type InputGap,
  type InputSink
} from './contract';
import { Controllers } from './controllers.svelte';
import { EngineSource } from './engine';
import { TRIGGER_OFF } from './hid/formats';

// The UI side of the app's pipeline, with the Tauri host replaced by @tauri-apps/api's mocks: the
// fake host below captures the Channels the source hands to engine_attach and plays recorded
// lines from shared/protocol/messages/ through them, as the real host relays the engine's.

const protocol = new URL('../../../../shared/protocol/messages/', import.meta.url);

function recorded(name: string): string[] {
  return readFileSync(new URL(name, protocol), 'utf8').split('\n').slice(0, -1);
}

/** Engine time minus page time, in microseconds, for the clocks the fake host answers. */
const OFFSET = 1_000_000;

interface Internals {
  runCallback(id: number, data: unknown): void;
}

class FakeHost {
  attaches: { channel: Channel<string>; events: Channel<HostEvent>; req: number }[] = [];
  /** Clocks not answered yet, and the req of every clock sent. */
  clocks: ClockCommand[] = [];
  clockReqs: number[] = [];
  refuseAttach: string | undefined;
  #index = 0;
  #seq = 0;
  #reqs = new Map<number, number>();

  constructor(private readonly page: { now: number }) {
    mockIPC((cmd, args) => {
      if (cmd === ENGINE_ATTACH) {
        if (this.refuseAttach) return Promise.reject(this.refuseAttach);
        this.attaches.push(args as FakeHost['attaches'][number]);
        this.#index = 0;
      } else if (cmd === ENGINE_SEND) {
        const { command } = args as { command: ClockCommand };
        this.clocks.push(command);
        this.clockReqs.push(command.req);
      }
      return null;
    });
  }

  get attach() {
    return this.attaches[this.attaches.length - 1];
  }

  #deliver(channel: { id: number }, index: number, message: unknown): void {
    (window as unknown as { __TAURI_INTERNALS__: Internals }).__TAURI_INTERNALS__.runCallback(
      channel.id,
      { index, message }
    );
  }

  /** Sends a line as it is. */
  raw(line: string): void {
    this.#deliver(this.attach.channel, this.#index++, line);
  }

  /**
   * Sends a recorded line, numbered after the last line sent (plus `skip` lost lines), since the
   * host's own clock answers are spliced in between. A recorded hello answers the attach in
   * progress, and so does the ack with the hello's req.
   */
  replay(line: string, skip = 0): void {
    const message = JSON.parse(line);
    if (message.type === 'hello') this.#reqs.set(message.req, this.attach.req);
    if ((message.type === 'hello' || message.type === 'ack') && this.#reqs.has(message.req)) {
      message.req = this.#reqs.get(message.req);
    }
    this.#seq += 1 + skip;
    message.seq = this.#seq;
    this.raw(JSON.stringify(message));
  }

  /** Answers the clocks one by one as the source sends them, each taking `ms` on the page's
   * clock, with the engine reading each at its midpoint. */
  async answerClocks(ms = [2, 2, 2, 2, 2]): Promise<void> {
    for (const duration of ms) {
      await settle();
      const command = this.clocks.shift()!;
      const start = this.page.now;
      this.page.now += duration;
      const t = Math.round(((start + this.page.now) / 2) * 1000) + OFFSET;
      this.replay(JSON.stringify({ type: 'clock', seq: 0, req: command.req, t }));
    }
    await settle();
  }

  event(event: HostEvent): void {
    this.#deliver(this.attach.events, 0, event);
  }
}

/** Lets promises and the dynamic import run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

let page: { now: number };
let host: FakeHost;
let calls: [string, ...unknown[]][];
let source: EngineSource | undefined;

const sink: InputSink = {
  connected: (device, state) => calls.push(['connected', device.id, state]),
  changed: (device, state) => calls.push(['changed', device.id, state]),
  input: (batch) => calls.push(['input', batch]),
  rate: (measurement) => calls.push(['rate', measurement]),
  gap: (gap) => calls.push(['gap', gap]),
  disconnected: (device, t) => calls.push(['disconnected', device, t]),
  status: (kind, status) => calls.push(['status', kind, status])
};

/** Starts a source whose first req is `firstReq`, feeding `to`, and waits for its attach. */
async function start(firstReq: number, to: InputSink = sink): Promise<EngineSource> {
  source = new EngineSource({ now: () => page.now, firstReq });
  source.start(to);
  // The first test waits for @tauri-apps/api to load. Not with vi.waitFor, which moves the fake
  // timers on while it waits, and the tests count the source's timers from here.
  const deadline = Date.now() + 5000;
  while (host.attaches.length === 0 && Date.now() < deadline) await settle();
  expect(host.attach.req).toBe(firstReq);
  return source;
}

/** Plays a snapshot's lines as the answer to the attach in progress, 10 ms after it, and
 * answers the clocks that follow. */
async function snapshot(lines: string[], skip = 0): Promise<void> {
  page.now += 10;
  lines.forEach((line, i) => host.replay(line, i === 0 ? skip : 0));
  await host.answerClocks();
}

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  page = { now: 1000 };
  calls = [];
  host = new FakeHost(page);
});

afterEach(() => {
  source?.stop();
  source = undefined;
  clearMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const since = (from: number) => calls.slice(from);

describe('EngineSource', () => {
  it('plays a recorded session with page times, holding lines until the clock offset exists', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    expect(calls).toEqual([['status', 'engine', 'starting']]);

    page.now += 10;
    host.replay(lines[0]); // hello
    host.replay(lines[1]); // device
    host.replay(lines[2]); // ack
    host.replay(lines[3]); // batch, before any clock answer
    await settle();
    expect(calls).toHaveLength(1);
    expect(host.clocks).toHaveLength(1);

    await host.answerClocks();
    expect(source!.clock).toEqual({ offsetUs: OFFSET, uncertaintyUs: 1000 });
    const device = 'engine:4f1c2a9e:1';
    expect(since(1)).toEqual([
      [
        'connected',
        device,
        { t: 1522400 - OFFSET, held: [], axes: [0, 0, 0, 0, 0, 0], changeCount: 0 }
      ],
      [
        'input',
        {
          device,
          firstChange: 0,
          buttons: [[1523350 - OFFSET, 0, 1]],
          axes: [[1523350 - OFFSET, 120, -340, 0, 0, 0, 0]]
        }
      ],
      ['status', 'engine', 'live']
    ]);

    // The rest of the session, less its own clock answer: the fake host answered the clocks.
    const before = calls.length;
    for (const line of lines.slice(5)) host.replay(line);
    expect(since(before)).toEqual([
      [
        'input',
        {
          device,
          firstChange: 1,
          buttons: [],
          axes: [
            [1540123 - OFFSET, 2400, -1800, 0, 0, 0, 0],
            [1541124 - OFFSET, 5100, -3900, 0, 0, 12, 0]
          ]
        }
      ],
      [
        'input',
        {
          device,
          firstChange: 1,
          buttons: [
            [1601000 - OFFSET, 0, 0],
            [1601000 - OFFSET, 8, 1]
          ],
          axes: []
        }
      ],
      ['rate', { device, t: 2523000 - OFFSET, hz: 212, kind: 'state_changes', windowUs: 1000000 }],
      [
        'input',
        {
          device,
          firstChange: 3,
          buttons: [[2599000 - OFFSET, 8, 0]],
          axes: [[2599000 - OFFSET, 0, 0, 0, 0, 0, 0]]
        }
      ],
      ['disconnected', device, 2600000 - OFFSET]
    ]);
    expect(host.attaches).toHaveLength(1);
  });

  it('takes the offset from the fastest round trip', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    page.now += 10;
    lines.slice(0, 3).forEach((line) => host.replay(line));
    await host.answerClocks([8, 6, 1, 4, 3]);
    expect(source!.clock).toEqual({ offsetUs: OFFSET, uncertaintyUs: 500 });
  });

  it('uses the attach alone when every clock answer is lost', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    page.now += 10;
    lines.slice(0, 4).forEach((line) => host.replay(line));
    for (let i = 0; i < CLOCK_ROUND_TRIPS; i++) {
      await settle();
      expect(calls).toHaveLength(1);
      vi.advanceTimersByTime(1000);
    }
    await settle();
    // The hello's t was read halfway through the attach's 10 ms round trip, at page time 1005 ms.
    const offset = 1523000 - 1_005_000;
    expect(source!.clock).toEqual({ offsetUs: offset, uncertaintyUs: 5000 });
    expect(calls[1]).toEqual([
      'connected',
      'engine:4f1c2a9e:1',
      { t: 1522400 - offset, held: [], axes: [0, 0, 0, 0, 0, 0], changeCount: 0 }
    ]);
    expect(calls.at(-1)).toEqual(['status', 'engine', 'live']);
  });

  it("ignores every line before its own attach's hello", async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    // An earlier page's stream: its hello answers another req, and a batch follows it.
    host.raw(JSON.stringify({ ...JSON.parse(lines[0]), seq: 1, req: 3 }));
    host.raw(JSON.stringify({ ...JSON.parse(lines[1]), seq: 2 }));
    host.raw(JSON.stringify({ ...JSON.parse(lines[5]), seq: 3, n: 0 }));
    await settle();
    expect(host.clocks).toHaveLength(0);
    expect(calls).toHaveLength(1);

    // Ours comes after them, in the same session.
    await snapshot(lines.slice(0, 3), 3);
    expect(calls.map((call) => call[0])).toEqual(['status', 'connected', 'status']);
    expect(host.attaches).toHaveLength(1);
  });

  it('attaches again after a lost line, and takes the new snapshot as the truth', async () => {
    const lines = recorded('devices.jsonl');
    await start(3);
    await snapshot(lines.slice(0, 6));
    host.replay(lines[6]); // a batch for device 3
    expect(calls.filter((call) => call[0] === 'connected')).toHaveLength(4);

    // Three lines lost before this one.
    host.replay(lines[7], 3);
    expect(host.attaches).toHaveLength(2);
    const req = host.attach.req;
    expect(req).toBe(3 + 1 + CLOCK_ROUND_TRIPS);
    // Lines still on their way for the old attach are ignored.
    host.replay(lines[9]);

    // The same session's snapshot: device 3 is still there, and nothing else is. What it did
    // between its last delivered change and the snapshot's state was in the lost lines; so was
    // what the others did before they went, at some time up to the snapshot's hello.
    const before = calls.length;
    await snapshot([lines[0], lines[7], lines[5]]);
    const gone = (id: number, from: number) => [
      [
        'gap',
        { device: `engine:b7d03e11:${id}`, from: from - OFFSET, to: 250 - OFFSET, lost: 'all' }
      ],
      ['disconnected', `engine:b7d03e11:${id}`, 250 - OFFSET]
    ];
    expect(since(before)).toEqual([
      ['gap', { device: 'engine:b7d03e11:3', from: 1450 - OFFSET, to: 1500 - OFFSET, lost: 'all' }],
      [
        'changed',
        'engine:b7d03e11:3',
        { t: 1500 - OFFSET, held: [0], axes: [129, 131], changeCount: 7 }
      ],
      ...gone(4, 245),
      ...gone(5, 248),
      ...gone(6, 249)
    ]);
  });

  it('marks no gap for a device gone after a snapshot no later than its last input', async () => {
    const lines = recorded('devices.jsonl');
    await start(3);
    await snapshot(lines.slice(0, 6));
    host.replay(lines[6]); // device 3's batch, up to 1450
    host.raw('{"type":"batch","seq":');
    expect(host.attaches).toHaveLength(2);

    // The new snapshot's hello, at 250, is before device 3's last row: nothing is missing.
    const before = calls.length;
    await snapshot([lines[0], lines[5]]);
    const gaps = since(before).filter((call) => call[0] === 'gap');
    expect(gaps.map((call) => (call[1] as InputGap).device)).toEqual([
      'engine:b7d03e11:4',
      'engine:b7d03e11:5',
      'engine:b7d03e11:6'
    ]);
    expect(since(before)).toContainEqual(['disconnected', 'engine:b7d03e11:3', 250 - OFFSET]);
  });

  it('attaches again after a line it cannot parse', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    host.raw('{"type":"batch","seq":');
    expect(host.attaches).toHaveLength(2);
  });

  it('attaches again when no snapshot comes, pausing longer each time, and never gives up', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    // Each attach waits a second; the pauses between them are 0, 1, 2, 4, then 8 s at most.
    const attachedAt = [1000, 3000, 6000, 11000, 20000, 29000, 38000];
    let elapsed = 0;
    for (const [i, at] of attachedAt.entries()) {
      vi.advanceTimersByTime(at - 1 - elapsed);
      await settle();
      expect(host.attaches).toHaveLength(i + 1);
      vi.advanceTimersByTime(1);
      await settle();
      expect(host.attaches).toHaveLength(i + 2);
      elapsed = at;
    }
    // A slow engine answers in the end, and the latest attach's snapshot is taken.
    await snapshot(lines.slice(0, 3));
    expect(calls.map((call) => call.slice(0, 3))).toEqual([
      ['status', 'engine', 'starting'],
      ['connected', 'engine:4f1c2a9e:1', expect.anything()],
      ['status', 'engine', 'live']
    ]);
  });

  it('is restarting while an engine that was live does not answer', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    host.raw('{"type":"batch","seq":');
    expect(host.attaches).toHaveLength(2);
    vi.advanceTimersByTime(1000);
    await settle();
    expect(calls.at(-1)).toEqual(['status', 'engine', 'restarting']);
    expect(host.attaches).toHaveLength(3);
    await snapshot(lines.slice(0, 3));
    expect(calls.at(-1)).toEqual(['status', 'engine', 'live']);
  });

  it('hears that the engine exited while it pauses between attaches', async () => {
    await start(7);
    vi.advanceTimersByTime(2000);
    await settle();
    // The second attach went unanswered, and the third waits a second more.
    expect(host.attaches).toHaveLength(2);
    host.event({ type: 'engine_exited' });
    vi.advanceTimersByTime(10_000);
    await settle();
    expect(host.attaches).toHaveLength(2);
    expect(calls.at(-1)).toEqual(['status', 'engine', 'failed']);
  });

  it('wraps its req at 2^32', async () => {
    const lines = recorded('session.jsonl');
    await start(4294967295);
    await snapshot(lines.slice(0, 3));
    expect(host.clockReqs).toEqual([0, 1, 2, 3, 4]);
  });

  it('ignores a clock answer that came too late, or answers a req it never sent', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    page.now += 10;
    lines.slice(0, 3).forEach((line) => host.replay(line));
    await settle();
    // The first clock's answer does not come within a second, so the second clock is sent.
    vi.advanceTimersByTime(1000);
    await settle();
    expect(host.clockReqs).toEqual([8, 9]);
    const late = host.clocks.shift()!;
    // Instant answers with a wildly different offset: taken, either would win as the fastest.
    const wrong = page.now * 1000 + 5 * OFFSET;
    host.replay(JSON.stringify({ type: 'clock', seq: 0, req: late.req, t: wrong }));
    host.replay(JSON.stringify({ type: 'clock', seq: 0, req: 123456, t: wrong }));
    await host.answerClocks([2, 2, 2, 2]);
    expect(source!.clock).toEqual({ offsetUs: OFFSET, uncertaintyUs: 1000 });
    expect(calls.at(-1)).toEqual(['status', 'engine', 'live']);
  });

  it('drops everything from an engine that restarted', async () => {
    const lines = recorded('restart.jsonl');
    await start(1);
    await snapshot(lines.slice(0, 3));
    // The engine restarted: lines were lost, and the new attach finds a new session.
    host.replay(lines[6], 1);
    expect(host.attaches).toHaveLength(2);
    const before = calls.length;
    await snapshot(lines.slice(3, 6));
    host.replay(lines[6]);
    expect(since(before)).toEqual([
      ['disconnected', 'engine:4f1c2a9e:3', 1200 - OFFSET],
      [
        'connected',
        'engine:9d2e7b40:1',
        { t: 1100 - OFFSET, held: [], axes: [0, 0, 0, 0, 0, 0], changeCount: 0 }
      ],
      [
        'input',
        { device: 'engine:9d2e7b40:1', firstChange: 0, buttons: [[2000 - OFFSET, 3, 1]], axes: [] }
      ]
    ]);
  });

  it('converts gaps to page times, as lost axis rows', async () => {
    const lines = recorded('devices.jsonl');
    await start(3);
    await snapshot(lines.slice(0, 6));
    lines.slice(6, 9).forEach((line) => host.replay(line));
    expect(calls.at(-1)).toEqual([
      'gap',
      { device: 'engine:b7d03e11:4', from: 1500 - OFFSET, to: 2400 - OFFSET, lost: 'axes' }
    ]);
  });

  it("passes on a HID device's descriptor, and its raw reports with page times", async () => {
    const lines = recorded('hid.jsonl');
    const infos: DeviceInfo[] = [];
    await start(1, { ...sink, connected: (device) => infos.push(device) });
    await snapshot(lines.slice(0, 4));
    expect(infos[0].hid).toEqual({
      productName: 'DualSense Wireless Controller',
      collections: [{ usagePage: 1, usage: 5, inputReports: [[1, 63]] }]
    });
    // Which stream the device is on, for the Raw tab's box.
    expect(infos[0].stream).toBe('thinned');

    lines.slice(4, 6).forEach((line) => host.replay(line));
    const batches = calls.filter(([kind]) => kind === 'input').map(([, batch]) => batch);
    const reports = (batches as InputBatch[]).map((batch) => batch.reports ?? []);
    expect(reports.map((r) => r.map(({ t, id }) => [t, id]))).toEqual([
      [[990 - OFFSET, 1]],
      [[1500 - OFFSET, 1]]
    ]);
    // The bytes after the id, as the pad sent them in the USB capture: at rest, then ✕ held.
    const bytes = (data: DataView) => [...new Uint8Array(data.buffer, data.byteOffset, 8)];
    expect(reports[0][0].data.byteLength).toBe(63);
    expect(bytes(reports[0][0].data)).toEqual([128, 131, 128, 128, 0, 0, 208, 0x08]);
    expect(bytes(reports[1][0].data)).toEqual([127, 131, 127, 128, 0, 0, 107, 0x28]);
  });

  it('passes on touch, motion and battery, with page times', async () => {
    const lines = recorded('extras.jsonl');
    const infos: DeviceInfo[] = [];
    const states: DeviceState[] = [];
    await start(9, {
      ...sink,
      connected: (device, state) => (infos.push(device), states.push(state))
    });
    await snapshot(lines.slice(0, 3));
    expect(infos[0]).toMatchObject({
      touch: { contacts: 2, width: 1920, height: 1080 },
      motion: { gyroRange: 2000, accelRange: 4 },
      battery: { max: 10 },
      capabilities: { touch: 'read', motion: 'read', battery: 'read' }
    });
    expect(states[0]).toMatchObject({
      touch: [-1, 0, 0, -1, 0, 0],
      motion: [0, 0, 0, 0, 8192, 0],
      battery: { level: 3, status: 'discharging' }
    });

    host.replay(lines[3]);
    const [batch] = calls.filter(([kind]) => kind === 'input').map(([, b]) => b as InputBatch);
    expect(batch.touch?.map((row) => row[0])).toEqual([5100, 5200, 5300].map((t) => t - OFFSET));
    expect(batch.touch?.[2]).toEqual([5300 - OFFSET, 7, 980, 545, 8, 100, 1000]);
    expect(batch.motion?.map((row) => row[0])).toEqual([5100 - OFFSET, 5101 - OFFSET]);
    expect(batch.battery).toEqual({ t: 5300 - OFFSET, level: 4, status: 'charging' });
  });

  it("passes on a Steam Controller's touch sensors, each change with its page time", async () => {
    const lines = recorded('steam.jsonl');
    const infos: DeviceInfo[] = [];
    const states: DeviceState[] = [];
    await start(7, {
      ...sink,
      connected: (device, state) => (infos.push(device), states.push(state))
    });
    await snapshot(lines.slice(0, 3));
    expect(infos[0]).toMatchObject({
      capsense: { sensors: ['left_stick', 'right_stick', 'left_grip', 'right_grip'] },
      capabilities: { capsense: 'read' }
    });
    expect(states[0].capsense).toBe(0);

    lines.slice(3).forEach((line) => host.replay(line));
    const batches = calls.filter(([kind]) => kind === 'input').map(([, b]) => b as InputBatch);
    expect(batches.flatMap((batch) => batch.capsense ?? [])).toEqual([
      [5116 - OFFSET, 0b0100],
      [5120 - OFFSET, 0b0110]
    ]);
  });

  it("passes on a Switch Pro Controller's colours and player lights, with page times", async () => {
    const lines = recorded('switch-pro.jsonl');
    const infos: DeviceInfo[] = [];
    const states: DeviceState[] = [];
    await start(1, {
      ...sink,
      connected: (device, state) => (infos.push(device), states.push(state))
    });
    await snapshot(lines.slice(0, 5));
    // A genuine pad, which stores its grips' colours too, and its lights as it answered at once.
    expect(infos[0]).toMatchObject({
      playerLights: { count: 4 },
      colours: {
        body: [50, 50, 50],
        buttons: [230, 230, 230],
        grips: [
          [30, 30, 30],
          [40, 40, 40]
        ]
      },
      capabilities: { players: 'write', home: 'write', tones: 'write', playerLights: 'read' }
    });
    expect(states[0].playerLights).toEqual({ lit: 1, flashing: 0 });
    // A copy that stores no colours and has not answered yet; and an XInput pad, with neither.
    expect(infos[1].playerLights).toEqual({ count: 4 });
    expect(infos[1].colours).toBeUndefined();
    expect(states[1].playerLights).toBeUndefined();
    expect(infos[2].playerLights).toBeUndefined();
    expect(infos[2].capabilities).toMatchObject({ home: 'none', playerLights: 'none' });

    [lines[7], lines[9]].forEach((line) => host.replay(line));
    const batches = calls.filter(([kind]) => kind === 'input').map(([, b]) => b as InputBatch);
    expect(batches.map((batch) => batch.playerLights)).toEqual([
      { t: 1500 - OFFSET, lit: 3, flashing: 4 },
      { t: 20000 - OFFSET, lit: 1, flashing: 0 }
    ]);
  });

  it('reads on when a pad that stores its colours is declared again for its full stream', async () => {
    const lines = recorded('switch-pro.jsonl');
    const changed: DeviceInfo[] = [];
    await start(1, { ...sink, changed: (device) => changed.push(device) });
    await snapshot(lines.slice(0, 5));
    // The Timing tab asks for the genuine pad's full stream, and the engine declares it again
    // under its id, with the same colours, then acks.
    source!.stream('engine:7c3a9e51:1', 'full');
    const { req } = host.clocks.at(-1)!;
    host.replay(lines[14]);
    host.replay(JSON.stringify({ ...JSON.parse(lines[15]), req }));
    expect(changed).toEqual([
      expect.objectContaining({
        id: 'engine:7c3a9e51:1',
        stream: 'full',
        colours: JSON.parse(lines[1]).colours
      })
    ]);
    expect(host.attaches).toHaveLength(1);
  });

  it("asks the engine for a device's full stream, and for nothing it does not have", async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    const sent = host.clocks.length;
    source!.stream('engine:4f1c2a9e:1', 'full');
    source!.stream('engine:4f1c2a9e:2', 'full');
    source!.stream('engine:ffffffff:1', 'full');
    expect(host.clocks.slice(sent)).toEqual([
      { type: 'stream', req: expect.any(Number), id: 1, stream: 'full' }
    ]);
  });

  it('turns keyboard capture on and off, and passes on the keyboard it declares', async () => {
    const lines = recorded('keyboard.jsonl');
    const infos: DeviceInfo[] = [];
    await start(3, { ...sink, connected: (device) => infos.push(device) });
    await snapshot(lines.slice(0, 2));

    const on = source!.keyboard({ south: 'ShiftLeft', dpad_up: 'ArrowUp', right_trigger: 'KeyX' });
    await settle();
    const command = host.clocks.at(-1)!;
    expect(command).toEqual({
      type: 'keyboard',
      req: expect.any(Number),
      keys: { south: 'ShiftLeft', dpad_up: 'ArrowUp', right_trigger: 'KeyX' }
    });
    // The engine's answer: the keyboard line, the keyboard's device line, and the ack.
    host.replay(lines[2]);
    host.replay(lines[3]);
    host.replay(JSON.stringify({ type: 'ack', seq: 0, req: command.req, ok: true, code: 'ok' }));
    await expect(on).resolves.toBe(true);
    expect(infos[0]).toMatchObject({
      source: 'engine',
      key: 'keyboard',
      keyboard: true,
      buttons: [{ id: 'south' }, { id: 'dpad_up' }]
    });

    // An engine that cannot capture refuses; one that does not answer in time counts as refused.
    const refused = source!.keyboard({ south: 'KeyJ' });
    await settle();
    const req = host.clocks.at(-1)!.req;
    host.replay(JSON.stringify({ type: 'ack', seq: 0, req, ok: false, code: 'invalid_command' }));
    await expect(refused).resolves.toBe(false);
    const unanswered = source!.keyboard({});
    await settle();
    vi.advanceTimersByTime(1000);
    await expect(unanswered).resolves.toBe(false);
  });

  it('rumbles a device the engine reads, and says whether the engine set its motors', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    const sent = host.clocks.length;
    const done = source!.rumble('engine:4f1c2a9e:1', 0.8, 1.5, 500_000);
    await settle();
    const command = host.clocks.at(-1)!;
    // Both motors as the engine's 16-bit values, clamped, for the duration in microseconds.
    expect(command).toEqual({
      type: 'rumble',
      req: expect.any(Number),
      id: 1,
      strong: 52428,
      weak: 65535,
      durationUs: 500_000
    });
    host.replay(JSON.stringify({ type: 'ack', seq: 0, req: command.req, ok: true, code: 'ok' }));
    await expect(done).resolves.toBe(true);

    // Each motor alone, as the vibration test plays them: the other at 0.
    for (const [strong, weak, motors] of [
      [0.8, 0, [52428, 0]],
      [0, 0.8, [0, 52428]]
    ] as const) {
      const alone = source!.rumble('engine:4f1c2a9e:1', strong, weak, 500_000);
      await settle();
      const { req, ...rest } = host.clocks.at(-1)!;
      expect(rest).toEqual({
        type: 'rumble',
        id: 1,
        strong: motors[0],
        weak: motors[1],
        durationUs: 500_000
      });
      host.replay(JSON.stringify({ type: 'ack', seq: 0, req, ok: true, code: 'ok' }));
      await expect(alone).resolves.toBe(true);
    }

    // A device it does not have is never asked for; one it refuses, or does not answer for, is
    // not rumbled.
    await expect(source!.rumble('engine:ffffffff:1', 1, 1, 500_000)).resolves.toBe(false);
    expect(host.clocks).toHaveLength(sent + 3);
    const refused = source!.rumble('engine:4f1c2a9e:1', 1, 1, 500_000);
    await settle();
    const req = host.clocks.at(-1)!.req;
    host.replay(JSON.stringify({ type: 'ack', seq: 0, req, ok: false, code: 'invalid_command' }));
    await expect(refused).resolves.toBe(false);
    const unanswered = source!.rumble('engine:4f1c2a9e:1', 1, 1, 500_000);
    await settle();
    vi.advanceTimersByTime(1000);
    await expect(unanswered).resolves.toBe(false);
  });

  it("sets a device's lights and trigger effects, and says whether the engine took them", async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    const pad = 'engine:4f1c2a9e:1';
    const sent = host.clocks.length;
    /** Answers the latest command, or the one `back` before it. */
    const ack = (ok = true, back = 1) => {
      const { req } = host.clocks.at(-back)!;
      const code = ok ? 'ok' : 'invalid_command';
      host.replay(JSON.stringify({ type: 'ack', seq: 0, req, ok, code }));
    };

    // The light bar and the player lights, each only where given.
    const lit = source!.setLights(pad, { light: [255, 0, 64], players: 4 });
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'light',
      req: expect.any(Number),
      id: 1,
      light: [255, 0, 64],
      players: 4
    });
    ack();
    await expect(lit).resolves.toBe(true);
    const out = source!.setLights(pad, { players: 0 });
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'light',
      req: expect.any(Number),
      id: 1,
      players: 0
    });
    ack(false);
    await expect(out).resolves.toBe(false);

    // The same effect on both triggers is one command, its bytes in lowercase hexadecimal.
    const feedback = Uint8Array.of(0x21, 0xf8, 0x03, 0x00, 0x48, 0x92, 0x24, 0, 0, 0, 0);
    const both = source!.setTriggers(pad, { left: feedback, right: feedback.slice() });
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'trigger',
      req: expect.any(Number),
      id: 1,
      side: 'both',
      effect: '21f8030048922400000000'
    });
    ack();
    await expect(both).resolves.toBe(true);

    // Two different ones are a command each, and both must be taken.
    const two = source!.setTriggers(pad, { left: feedback, right: TRIGGER_OFF });
    await settle();
    expect(host.clocks.slice(-2)).toMatchObject([
      { type: 'trigger', id: 1, side: 'left', effect: '21f8030048922400000000' },
      { type: 'trigger', id: 1, side: 'right', effect: '0500000000000000000000' }
    ]);
    ack(true, 2);
    ack(false);
    await expect(two).resolves.toBe(false);

    // A device it does not have, or a write that sets nothing, is never asked for.
    await expect(source!.setLights('engine:ffffffff:1', { light: [1, 2, 3] })).resolves.toBe(false);
    await expect(source!.setLights(pad, {})).resolves.toBe(false);
    await expect(source!.setTriggers(pad, {})).resolves.toBe(false);
    expect(host.clocks).toHaveLength(sent + 5);
  });

  it("sets a Switch Pro Controller's player lights and Home ring, and plays its tones", async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    const pad = 'engine:4f1c2a9e:1';
    const ack = () => {
      const { req } = host.clocks.at(-1)!;
      host.replay(JSON.stringify({ type: 'ack', seq: 0, req, ok: true, code: 'ok' }));
    };

    // Those that flash go only with the player lights, and only where some do.
    const lit = source!.setLights(pad, { players: 0b0011, flashing: 0b0100, home: 8 });
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'light',
      req: expect.any(Number),
      id: 1,
      players: 3,
      flashing: 4,
      home: 8
    });
    ack();
    await expect(lit).resolves.toBe(true);
    void source!.setLights(pad, { players: 1, flashing: 0 });
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'light',
      req: expect.any(Number),
      id: 1,
      players: 1
    });
    ack();
    void source!.setLights(pad, { flashing: 2, home: 0 });
    await settle();
    expect(host.clocks.at(-1)).toEqual({ type: 'light', req: expect.any(Number), id: 1, home: 0 });
    ack();

    // A tone's frequency, amplitude and duration are kept within what the engine takes.
    const tone = source!.tone(pad, 'left', 20.4, 1500, 9_000_000);
    await settle();
    expect(host.clocks.at(-1)).toEqual({
      type: 'tone',
      req: expect.any(Number),
      id: 1,
      side: 'left',
      hz: 41,
      amplitude: 1000,
      durationUs: 5_000_000
    });
    ack();
    await expect(tone).resolves.toBe(true);
    await expect(source!.tone('engine:ffffffff:1', 'both', 160, 500, 1000)).resolves.toBe(false);
  });

  it('stops for an engine speaking an unknown major', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    host.replay(JSON.stringify({ ...JSON.parse(lines[0]), protocol: '1.0' }));
    await settle();
    expect(calls.at(-1)).toEqual(['status', 'engine', 'incompatible']);
    expect(host.clocks).toHaveLength(0);
  });

  it('drops every device when the engine exits', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    page.now = 5000;
    host.event({ type: 'engine_exited', code: 1 });
    expect(calls.slice(-2)).toEqual([
      ['disconnected', 'engine:4f1c2a9e:1', 5_000_000],
      ['status', 'engine', 'failed']
    ]);
  });

  it('is unavailable when the host has no engine', async () => {
    host.refuseAttach = 'engine_unavailable';
    source = new EngineSource({ now: () => page.now, firstReq: 1 });
    source.start(sink);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual([
      ['status', 'engine', 'starting'],
      ['status', 'engine', 'unavailable']
    ]);
  });

  it('disconnects everything when stopped', async () => {
    const lines = recorded('session.jsonl');
    await start(7);
    await snapshot(lines.slice(0, 3));
    page.now = 7000;
    source!.stop();
    expect(calls.at(-1)).toEqual(['disconnected', 'engine:4f1c2a9e:1', 7_000_000]);
  });
});

// The whole of the app's pipeline on the page: recorded lines through the source, into the
// Controllers state the component reads.
describe('EngineSource feeding Controllers', () => {
  /** A batch of axis rows for the XInput pad of devices.jsonl, with both triggers' raw values
   * from 0 to 255 in each row. */
  const triggerRows = (rows: [t: number, left: number, right: number][]) =>
    JSON.stringify({
      type: 'batch',
      seq: 0,
      id: 4,
      n: 2,
      b: [],
      a: rows.map(([t, left, right]) => [t, 0, 0, 0, 0, left, right])
    });

  it('presses and releases a trigger as its rows cross the thresholds', async () => {
    const lines = recorded('devices.jsonl');
    const controllers = new Controllers();
    await start(3, controllers);
    await snapshot(lines.slice(0, 6));
    const pad = controllers.devices.find((c) => c.info.id === 'engine:b7d03e11:4')!;
    // The snapshot has RT fully pulled; the pad's other axes are not triggers.
    expect(pad.triggers).toEqual([false, false, false, false, false, true]);

    // 31 of 255 is between the thresholds, 77 past the press point, 10 below the release point.
    host.replay(triggerRows([[300, 31, 255]]));
    expect(pad.triggers.slice(4)).toEqual([false, true]);
    host.replay(
      triggerRows([
        [310, 77, 255],
        [320, 31, 10]
      ])
    );
    expect(pad.triggers.slice(4)).toEqual([true, false]);
    expect(pad.axes).toEqual([0, 0, 0, 0, 31, 10]);
    host.replay(triggerRows([[330, 10, 31]]));
    expect(pad.triggers.slice(4)).toEqual([false, false]);
  });

  it('reads every row of a batch, not only the last', async () => {
    const lines = recorded('devices.jsonl');
    const controllers = new Controllers();
    await start(3, controllers);
    await snapshot(lines.slice(0, 6));
    const pad = controllers.devices.find((c) => c.info.id === 'engine:b7d03e11:4')!;
    // A pull past the press point and back to between the thresholds, inside one batch: pressed,
    // though the last row alone would not press a trigger that was at rest.
    host.replay(
      triggerRows([
        [300, 0, 255],
        [310, 77, 255],
        [320, 31, 255]
      ])
    );
    expect(pad.triggers[4]).toBe(true);
  });
});
