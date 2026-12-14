import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KEYBOARD_CAPABILITIES,
  KEYBOARD_KEY,
  PROTOCOL,
  WRITES,
  keyboardControls,
  type DeviceId,
  type DeviceInfo,
  type DeviceState,
  type InputBatch,
  type InputGap,
  type InputSink,
  type Micros,
  type RateMeasurement,
  type SourceKind
} from './contract';
import { fromHex, toHex } from './hex';
import { LineParser } from './lines';
import { RecordedSource } from './recorded.svelte';
import { Recorder, fileName } from './recorder.svelte';
import {
  GAMEPAD_SCALE,
  RECORDING_FORMAT,
  RecordingWriter,
  readHeader,
  recordingFieldsProblem,
  splitByReport
} from './recording';

// Recordings (docs/plan.md, Recordings): what each source delivers about a pad, written as lines by
// the recorder, then played back by the recorded source, must reach the screen as it did.

/** Every call a sink was given, copied as plain data, a raw report's bytes as hexadecimal. */
type Call =
  | { call: 'connected' | 'changed'; info: DeviceInfo; state: DeviceState }
  | { call: 'input'; batch: InputBatch }
  | { call: 'rate'; measurement: RateMeasurement }
  | { call: 'gap'; gap: InputGap }
  | { call: 'disconnected'; device: DeviceId; t: Micros };

class Log implements InputSink {
  calls: Call[] = [];
  connected(info: DeviceInfo, state: DeviceState): void {
    this.calls.push({ call: 'connected', info: copy(info), state: copy(state) });
  }
  changed(info: DeviceInfo, state: DeviceState): void {
    this.calls.push({ call: 'changed', info: copy(info), state: copy(state) });
  }
  input(batch: InputBatch): void {
    const reports = batch.reports?.map(({ t, id, data }) => ({ t, id, data: toHex(data) }));
    const plain = copy({ ...batch, reports: undefined }) as InputBatch;
    if (reports) (plain as unknown as { reports: unknown }).reports = reports;
    else delete plain.reports;
    this.calls.push({ call: 'input', batch: plain });
  }
  rate(measurement: RateMeasurement): void {
    this.calls.push({ call: 'rate', measurement: copy(measurement) });
  }
  gap(gap: InputGap): void {
    this.calls.push({ call: 'gap', gap: copy(gap) });
  }
  disconnected(device: DeviceId, t: Micros): void {
    this.calls.push({ call: 'disconnected', device, t });
  }
  status(): void {}
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Bytes, as a raw report carries them. */
function bytes(hex: string): DataView {
  return fromHex(hex);
}

/** A source's calls about one pad, made against both the recorder, which passes them on to a log,
 * and nothing else: what the pad did, as the screen saw it. */
type Script = (sink: InputSink) => void;

/**
 * Records a pad as `script` delivers it, from the moment it is declared, and plays the saved file
 * back from the same moment on the page's clock, so every time should come back as it went. Gives
 * the calls the screen had from the source, those it had from the recording, and the file.
 */
function roundTrip(script: Script, id: DeviceId): { live: Call[]; played: Call[]; text: string } {
  vi.setSystemTime(1000);
  const live = new Log();
  const recorder = new Recorder(live, { now: () => Date.now(), date: () => new Date(2026, 9, 3) });
  // Declared, recorded, then everything else the script does.
  let started = false;
  const sink: InputSink = {
    connected(info, state) {
      recorder.connected(info, state);
      if (!started && info.id === id) {
        recorder.start(id);
        started = true;
      }
    },
    changed: (info, state) => recorder.changed(info, state),
    input: (batch) => recorder.input(batch),
    rate: (measurement) => recorder.rate(measurement),
    gap: (gap) => recorder.gap(gap),
    disconnected: (device, t) => recorder.disconnected(device, t),
    status: () => {}
  };
  script(sink);
  recorder.stop();
  const file = recorder.take()!;
  expect(file.name).toMatch(/^padbench-[a-z]+-20261003-000000\.jsonl$/);

  vi.setSystemTime(1000);
  const played = new Log();
  const recorded = new RecordedSource({ now: () => Date.now() });
  recorded.start(played);
  recorded.open(file.text, file.name);
  vi.advanceTimersByTime(60_000);
  expect(recorded.playback).toEqual({ name: file.name, state: 'ended' });
  expect(played.calls.length).toBeGreaterThanOrEqual(live.calls.length);
  expect(live.calls.length).toBeGreaterThan(4);
  return { live: live.calls, played: played.calls, text: file.text };
}

/** What the screen had from a recording, as it would have had it from the source: each device by
 * the id the source gave it, in order, and without what only a recording says. */
function asLive(calls: Call[], ids: DeviceId[]): Call[] {
  const map = new Map<DeviceId, DeviceId>();
  const idOf = (id: DeviceId) => {
    if (!map.has(id)) map.set(id, ids[map.size]);
    return map.get(id)!;
  };
  return calls.map((c) => {
    switch (c.call) {
      case 'connected':
      case 'changed': {
        const info = { ...c.info, id: idOf(c.info.id) };
        expect(info.recording).toMatch(/^padbench-[a-z]+-\d{8}-\d{6}\.jsonl$/);
        delete info.recording;
        return { ...c, info };
      }
      case 'input':
        return { ...c, batch: { ...c.batch, device: idOf(c.batch.device) } };
      case 'rate':
        return { ...c, measurement: { ...c.measurement, device: idOf(c.measurement.device) } };
      case 'gap':
        return { ...c, gap: { ...c.gap, device: idOf(c.gap.device) } };
      case 'disconnected':
        return { ...c, device: idOf(c.device) };
    }
  });
}

/** A source's own calls, with no writes, as a recording plays them back. */
function noWrites(calls: Call[]): Call[] {
  return calls.map((c) =>
    c.call === 'connected' || c.call === 'changed'
      ? {
          ...c,
          info: {
            ...c.info,
            capabilities: {
              ...c.info.capabilities,
              ...Object.fromEntries(WRITES.map((write) => [write, 'none']))
            }
          }
        }
      : c
  );
}

/** Every line after a recording's header, through the line parser, after the hello it stands
 * for: none may be refused. */
function parseAll(text: string): void {
  const [header, ...lines] = text.split('\n');
  expect(lines.pop()).toBe('');
  const parsed = readHeader(header);
  expect(typeof parsed).toBe('object');
  const parser = new LineParser();
  parser.parse(
    JSON.stringify({
      type: 'hello',
      seq: 0,
      req: 0,
      session: 's',
      protocol: PROTOCOL,
      engine: '',
      t: 0,
      keyboard: false
    })
  );
  for (const line of lines) {
    const result = parser.parse(line);
    expect(result, line).toMatchObject({ kind: 'message', missed: 0, lost: 0 });
    if (result.kind === 'message') {
      expect(recordingFieldsProblem(result.message as never), line).toBeUndefined();
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a recording header', () => {
  const header = { type: 'recording', format: 1, protocol: PROTOCOL, source: 'webhid', t: 5 };
  const line = (fields: Record<string, unknown>) => JSON.stringify({ ...header, ...fields });

  it('names the format, the protocol, the source and when it began', () => {
    expect(readHeader(JSON.stringify(header))).toEqual(header);
    expect(RECORDING_FORMAT).toBe(1);
  });

  it('refuses a file that is no recording', () => {
    expect(readHeader('')).toBe('not_recording');
    expect(readHeader('{"type":"hello"}')).toBe('not_recording');
    expect(readHeader('[1]')).toBe('not_recording');
    expect(readHeader(line({ source: 'recorded' }))).toBe('not_recording');
    expect(readHeader(line({ t: -1 }))).toBe('not_recording');
    expect(readHeader(line({ format: 0 }))).toBe('not_recording');
    expect(readHeader(line({ protocol: '1' }))).toBe('not_recording');
  });

  it('refuses a newer format, and a protocol major this padbench does not speak', () => {
    expect(readHeader(line({ format: RECORDING_FORMAT + 1 }))).toBe('newer_format');
    const major = Number(PROTOCOL.split('.')[0]) + 1;
    expect(readHeader(line({ protocol: `${major}.0` }))).toBe('other_protocol');
    // A newer minor adds only what an older padbench may pass over.
    expect(readHeader(line({ protocol: `${PROTOCOL.split('.')[0]}.99` }))).toMatchObject({
      type: 'recording'
    });
  });

  it('carries the pad’s details where it was saved with them', () => {
    const details = 'PadBench 0.1.0\nController: DualSense';
    expect(readHeader(line({ details }))).toEqual({ ...header, details });
    // Anything else in their place is passed over, as an older padbench passes over them all.
    expect(readHeader(line({ details: 7 }))).toEqual(header);
  });

  it('carries the map that named the pad where it was recorded', () => {
    const map = { map: { south: 'button1', lefty: 'axis1~' }, repeats: ['button9'] };
    expect(readHeader(line({ map }))).toEqual({ ...header, map });
    // One that does not read as a map is passed over.
    for (const bad of [7, [], { map: 'south' }, { map: { south: 1 } }, { map: {}, repeats: [1] }]) {
      expect(readHeader(line({ map: bad }))).toEqual(header);
    }
  });

  it('is named for the source and the moment it began', () => {
    expect(fileName('engine', new Date(2026, 0, 2, 3, 4, 5))).toBe(
      'padbench-engine-20260102-030405.jsonl'
    );
  });
});

describe('the fields only a recording carries', () => {
  it('are checked', () => {
    const device = { type: 'device' };
    expect(recordingFieldsProblem({ ...device, scale: 0 })).toMatch(/scale/);
    expect(recordingFieldsProblem({ ...device, scale: 2 })).toBeUndefined();
    expect(recordingFieldsProblem({ ...device, reported: { id: 'x' } })).toMatch(/reported/);
    const reported = { id: 'x', mapping: 'standard', buttons: 17, axes: 4, xinput: false };
    expect(recordingFieldsProblem({ ...device, reported })).toBeUndefined();
    expect(recordingFieldsProblem({ type: 'gap', lost: 'axes' })).toMatch(/lost/);
    expect(recordingFieldsProblem({ type: 'gap', cause: 'gone' })).toMatch(/cause/);
    expect(recordingFieldsProblem({ type: 'gap', lost: 'all', cause: 'hidden' })).toBeUndefined();
  });
});

// The Gamepad API's pad: fractions for its axes, what the browser reported of it, and a gap while
// the page was hidden.
const gamepad: DeviceInfo = {
  id: 'gamepad:0',
  source: 'gamepad',
  key: '054c:0ce6',
  name: 'Wireless Controller',
  vendor: 0x054c,
  product: 0x0ce6,
  bus: 'unknown',
  buttons: [
    { id: 'south', raw: 'B0' },
    { id: 'east', raw: 'B1' }
  ],
  axes: [
    { id: 'leftx', raw: 'A0', min: -1, max: 1, center: 0, inverted: false },
    { id: 'left_trigger', raw: 'B6', min: 0, max: 1, center: 0, inverted: false }
  ],
  capabilities: {
    buttonChanges: { kind: 'sampled', intervalUs: 16_667 },
    reportRate: 'capped',
    touch: 'none',
    motion: 'none',
    battery: 'none',
    rumble: 'none'
  },
  reported: {
    id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttons: 17,
    axes: 4,
    xinput: false
  }
};

const gamepadScript: Script = (sink) => {
  sink.connected(gamepad, { t: 999_999, held: [], axes: [0, 0], changeCount: 0 });
  sink.input({ device: 'gamepad:0', firstChange: 0, buttons: [[1_000_000, 0, 1]], axes: [] });
  sink.input({
    device: 'gamepad:0',
    firstChange: 1,
    buttons: [],
    axes: [[1_016_000, -0.25, 0.5]]
  });
  sink.input({
    device: 'gamepad:0',
    firstChange: 1,
    buttons: [[1_032_000, 0, 0]],
    axes: [[1_032_000, 1, 0.00390625]]
  });
  sink.gap({ device: 'gamepad:0', from: 1_040_000, to: 2_600_000, lost: 'all', cause: 'hidden' });
  // Declared anew when its frames came at another pace.
  const slower = {
    ...gamepad,
    capabilities: {
      ...gamepad.capabilities,
      buttonChanges: { kind: 'sampled', intervalUs: 33_333 }
    }
  } satisfies DeviceInfo;
  sink.changed(slower, { t: 2_600_000, held: [], axes: [1, 0.00390625], changeCount: 2 });
  sink.input({ device: 'gamepad:0', firstChange: 2, buttons: [[2_610_000, 1, 1]], axes: [] });
  sink.disconnected('gamepad:0', 2_700_000);
};

// A DualSense through WebHID: every report in a batch, two of one id among them, touch, motion
// and battery, a rate, and a switch to its full report, which declares its extras anew.
const dualsense: DeviceInfo = {
  id: 'webhid:3',
  source: 'webhid',
  key: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  vendor: 0x054c,
  product: 0x0ce6,
  bus: 'bluetooth',
  buttons: [{ id: 'south', raw: '[8].5' }],
  axes: [{ id: 'leftx', raw: '[1]', min: 0, max: 255, center: 128, inverted: false }],
  capabilities: {
    buttonChanges: { kind: 'complete' },
    reportRate: 'reports',
    touch: 'after_switch',
    motion: 'after_switch',
    battery: 'after_switch',
    rumble: 'after_switch',
    light: 'after_switch',
    players: 'after_switch',
    triggers: 'after_switch'
  },
  hid: {
    productName: 'DualSense Wireless Controller',
    collections: [
      {
        usagePage: 1,
        usage: 5,
        inputReports: [
          [1, 9],
          [49, 77]
        ]
      }
    ]
  }
};
const full: DeviceInfo = {
  ...dualsense,
  capabilities: {
    ...dualsense.capabilities,
    touch: 'read',
    motion: 'read',
    battery: 'read',
    rumble: 'write',
    light: 'write',
    players: 'write',
    triggers: 'write'
  },
  touch: { raw: '[33]', contacts: 1, width: 1920, height: 1080 },
  motion: { raw: '[16]', gyroRange: 2000, accelRange: 4, clock: { hz: 3_000_000, bits: 32 } },
  battery: { raw: '[53]', max: 10 }
};

const webhidScript: Script = (sink) => {
  sink.connected(dualsense, { t: 1_000_000, held: [], axes: [128], changeCount: 0 });
  sink.input({
    device: 'webhid:3',
    firstChange: 0,
    buttons: [[1_002_000, 0, 1]],
    axes: [
      [1_002_000, 130],
      [1_004_000, 140]
    ],
    reports: [
      { t: 1_002_000, id: 1, data: bytes('82') },
      { t: 1_004_000, id: 1, data: bytes('8c') },
      { t: 1_006_000, id: 1, data: bytes('8c') }
    ]
  });
  sink.rate({ device: 'webhid:3', t: 2_000_000, hz: 499.6, kind: 'reports', windowUs: 1_000_000 });
  sink.changed(full, {
    t: 2_100_000,
    held: [0],
    axes: [140],
    changeCount: 1,
    touch: [-1, 0, 0],
    motion: [1, 2, 3, 4, 8192, 6, 70],
    battery: { level: 8, status: 'discharging' }
  });
  sink.input({
    device: 'webhid:3',
    firstChange: 1,
    buttons: [[2_104_000, 0, 0]],
    axes: [],
    reports: [{ t: 2_104_000, id: 49, data: bytes('0001') }],
    touch: [[2_104_000, 4, 960, 540]],
    motion: [[2_104_000, 1, 2, 3, 4, 8191, 6, 12_070]],
    battery: { t: 2_104_000, level: 7, status: 'charging' }
  });
  sink.disconnected('webhid:3', 2_200_000);
};

// The keyboard, in a browser: control ids only, its triggers as axes from 0 to 1, and focus lost.
const keys = keyboardControls({ south: 'ShiftLeft', dpad_up: 'ArrowUp', left_trigger: 'KeyV' });
const keyboard: DeviceInfo = {
  id: 'keyboard:0',
  source: 'keyboard',
  key: KEYBOARD_KEY,
  bus: 'unknown',
  ...keys,
  capabilities: KEYBOARD_CAPABILITIES,
  keyboard: true
};

const keyboardScript: Script = (sink) => {
  sink.connected(keyboard, { t: 999_000, held: [], axes: [0], changeCount: 0 });
  sink.gap({ device: 'keyboard:0', from: 999_000, to: 1_200_000, lost: 'all' });
  sink.input({ device: 'keyboard:0', firstChange: 0, buttons: [[1_300_000, 0, 1]], axes: [] });
  sink.input({ device: 'keyboard:0', firstChange: 1, buttons: [], axes: [[1_300_001, 1]] });
  sink.input({ device: 'keyboard:0', firstChange: 1, buttons: [[1_400_000, 0, 0]], axes: [] });
  sink.disconnected('keyboard:0', 1_500_000);
};

// The engine: its stream, a raw report, and a gap where it dropped rows.
const engineDevice: DeviceInfo = {
  id: 'engine:abc:7',
  source: 'engine',
  key: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  vendor: 0x054c,
  product: 0x0ce6,
  bus: 'usb',
  buttons: [{ id: 'south', raw: '[8].5' }],
  axes: [{ id: 'leftx', raw: '[1]', min: 0, max: 255, center: 128, inverted: false }],
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'reports', rumble: 'write' },
  stream: 'thinned',
  hid: dualsense.hid
};

const engineScript: Script = (sink) => {
  sink.connected(engineDevice, { t: 990_000, held: [], axes: [128], changeCount: 4 });
  sink.input({
    device: 'engine:abc:7',
    firstChange: 4,
    buttons: [[1_001_000, 0, 1]],
    axes: [
      [1_001_000, 0],
      [1_017_000, 255]
    ],
    reports: [{ t: 1_017_000, id: 1, data: bytes('ff') }]
  });
  sink.rate({
    device: 'engine:abc:7',
    t: 2_000_000,
    hz: 250,
    kind: 'reports',
    windowUs: 1_000_000
  });
  sink.gap({ device: 'engine:abc:7', from: 2_000_100, to: 2_010_000, lost: 'axes' });
  sink.changed(
    { ...engineDevice, stream: 'full' },
    { t: 2_020_000, held: [0], axes: [255], changeCount: 5 }
  );
};

// The engine's Switch Pro Controller, with the colours it stores, which are lists, declared again
// under its id when its full stream is asked for, as the Timing tab asks.
const switchPro: DeviceInfo = {
  id: 'engine:abc:8',
  source: 'engine',
  key: '057e:2009',
  name: 'Pro Controller',
  vendor: 0x057e,
  product: 0x2009,
  bus: 'usb',
  buttons: [{ id: 'south', raw: '[2].2' }],
  axes: [{ id: 'leftx', raw: '[5].0-[6].3', min: 510, max: 3540, center: 1980, inverted: false }],
  playerLights: { count: 4 },
  colours: {
    body: [50, 50, 50],
    buttons: [230, 230, 230],
    grips: [
      [30, 30, 30],
      [40, 40, 40]
    ]
  },
  capabilities: {
    buttonChanges: { kind: 'complete' },
    reportRate: 'reports',
    players: 'write',
    home: 'write',
    tones: 'write',
    playerLights: 'read'
  },
  stream: 'thinned'
};

const switchProScript: Script = (sink) => {
  const playerLights = { lit: 1, flashing: 0 };
  sink.connected(switchPro, { t: 990_000, held: [], axes: [1980], changeCount: 0, playerLights });
  sink.input({
    device: 'engine:abc:8',
    firstChange: 0,
    buttons: [[1_001_000, 0, 1]],
    axes: [[1_001_000, 2400]]
  });
  sink.changed(
    { ...switchPro, stream: 'full' },
    { t: 1_010_000, held: [0], axes: [2400], changeCount: 1, playerLights }
  );
  sink.input({
    device: 'engine:abc:8',
    firstChange: 1,
    buttons: [[1_020_000, 0, 0]],
    axes: [[1_020_000, 1980]]
  });
  sink.disconnected('engine:abc:8', 1_030_000);
};

describe('a recording of each source', () => {
  it('plays a Gamepad API pad back as the screen had it, its fractions and its gap included', () => {
    const { live, played, text } = roundTrip(gamepadScript, 'gamepad:0');
    parseAll(text);
    expect(asLive(played, ['gamepad:0'])).toEqual(noWrites(live));
    const device = JSON.parse(text.split('\n')[1]);
    expect(device.scale).toBe(GAMEPAD_SCALE);
    expect(device.axes[0]).toMatchObject({ min: -GAMEPAD_SCALE, max: GAMEPAD_SCALE });
    expect(JSON.parse(text.split('\n')[0])).toEqual({
      type: 'recording',
      format: 1,
      protocol: PROTOCOL,
      source: 'gamepad',
      t: 1
    });
  });

  it('plays a WebHID pad back with every report, and its switch as a pad declared anew', () => {
    const { live, played, text } = roundTrip(webhidScript, 'webhid:3');
    parseAll(text);
    // The batch carrying report 1 three times went as three lines, each its report's own.
    const batches = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((line) => line.type === 'batch');
    expect(batches.slice(0, 3).map((b) => b.r.map((r: { t: number }) => r.t))).toEqual([
      [2000],
      [4000],
      [6000]
    ]);
    expect(batches.slice(0, 3).map((b) => b.n)).toEqual([0, 1, 1]);

    // Played back: the same calls, the batch in its three parts, the rate in whole hertz, and
    // the switch as the pad removed and declared again.
    const ids = ['webhid:3', 'webhid:3'];
    const expected = noWrites(live).flatMap((c): Call[] => {
      if (c.call === 'input' && c.batch.reports?.length === 3)
        return splitByReport(c.batch).map((batch) => ({ call: 'input', batch: copy(batch) }));
      if (c.call === 'rate') return [{ ...c, measurement: { ...c.measurement, hz: 500 } }];
      if (c.call === 'changed')
        return [
          { call: 'disconnected', device: 'webhid:3', t: c.state.t },
          { ...c, call: 'connected' }
        ];
      return [c];
    });
    expect(asLive(played, ids)).toEqual(expected);
    expect(
      played.filter((c) => c.call === 'connected').map((c) => c.call === 'connected' && c.info.id)
    ).toEqual(['recorded:1:1', 'recorded:1:2']);
  });

  it('plays the keyboard back by its controls alone', () => {
    const { live, played, text } = roundTrip(keyboardScript, 'keyboard:0');
    parseAll(text);
    expect(asLive(played, ['keyboard:0'])).toEqual(noWrites(live));
    // No key is named anywhere in it.
    for (const key of ['ShiftLeft', 'ArrowUp', 'KeyV']) expect(text).not.toContain(key);
  });

  it('plays an engine pad back across an attach again, its snapshot ahead of what came', () => {
    // A lost line made the engine source attach again: what it held went, a gap says so, and the
    // new snapshot counts the changes the page never had.
    const script: Script = (sink) => {
      sink.connected(engineDevice, { t: 990_000, held: [], axes: [128], changeCount: 4 });
      sink.input({
        device: 'engine:abc:7',
        firstChange: 4,
        buttons: [[1_001_000, 0, 1]],
        axes: []
      });
      sink.gap({ device: 'engine:abc:7', from: 1_001_000, to: 1_050_000, lost: 'all' });
      sink.changed(engineDevice, { t: 1_050_000, held: [0], axes: [128], changeCount: 7 });
      sink.input({
        device: 'engine:abc:7',
        firstChange: 7,
        buttons: [[1_060_000, 0, 0]],
        axes: []
      });
    };
    const { live, played, text } = roundTrip(script, 'engine:abc:7');
    expect(asLive(played, ['engine:abc:7'])).toEqual(noWrites(live));
    expect(text.split('\n').filter(Boolean).at(-2)).toContain('"n":7');
  });

  it('plays an engine pad back with its stream, and the source still recording it', () => {
    const { live, played, text } = roundTrip(engineScript, 'engine:abc:7');
    parseAll(text);
    expect(asLive(played, ['engine:abc:7'])).toEqual(noWrites(live));
  });

  it('plays a pad declared again under its id back to its end, the colours it stores included', () => {
    const { live, played, text } = roundTrip(switchProScript, 'engine:abc:8');
    parseAll(text);
    const devices = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((line) => line.type === 'device');
    expect(devices.map(({ id, stream }) => [id, stream])).toEqual([
      [1, 'thinned'],
      [1, 'full']
    ]);
    expect(asLive(played, ['engine:abc:8'])).toEqual(noWrites(live));
  });
});

describe('the recorder', () => {
  const state = { t: 5_000, held: [], axes: [128], changeCount: 0 };

  it('passes everything on, and starts a recording from where a pad is now', () => {
    vi.setSystemTime(10);
    const live = new Log();
    const recorder = new Recorder(live, { now: () => Date.now() });
    recorder.connected(engineDevice, state);
    recorder.input({
      device: 'engine:abc:7',
      firstChange: 0,
      buttons: [[6_000, 0, 1]],
      axes: [[6_000, 40]]
    });
    expect(live.calls.map((c) => c.call)).toEqual(['connected', 'input']);
    expect(recorder.canRecord('engine:abc:7')).toBe(true);
    recorder.start('engine:abc:7');
    expect(recorder.canRecord('engine:abc:7')).toBe(false);
    recorder.stop();
    const { text } = recorder.take({
      details: 'Controller: test pad',
      map: { map: { south: 'button0' } }
    })!;
    const [header, device] = text.split('\n').map((line) => line && JSON.parse(line));
    // Saved with the pad's details, and the map that names it, as every recording is saved.
    expect(header.details).toBe('Controller: test pad');
    expect(header.map).toEqual({ map: { south: 'button0' } });
    // Declared as of its own declaration, which everything after comes later than, holding what
    // it holds now; the recording began at page time 10 ms.
    expect(header.t).toBe(5_000);
    expect(device).toMatchObject({ t: 0, n: 1, state: { held: [0], axes: [40] } });
    expect(recorder.recording).toBeUndefined();
  });

  it('stops when the pad goes, and keeps the recording to save', () => {
    const recorder = new Recorder(new Log(), { now: () => Date.now() });
    recorder.connected(engineDevice, state);
    recorder.start('engine:abc:7');
    recorder.disconnected('engine:abc:7', 9_000);
    expect(recorder.recording).toMatchObject({ device: 'engine:abc:7', ended: 'gone' });
    expect(recorder.take()!.text).toContain('"type":"removed"');
    expect(recorder.recording).toBeUndefined();
  });

  it('stops at its limit', () => {
    const recorder = new Recorder(new Log(), { now: () => Date.now(), limit: 2_000 });
    recorder.connected(engineDevice, state);
    recorder.start('engine:abc:7');
    for (let i = 0; i < 100 && !recorder.recording?.ended; i++) {
      recorder.input({
        device: 'engine:abc:7',
        firstChange: 0,
        buttons: [],
        axes: [[6_000 + i, 1]]
      });
    }
    expect(recorder.recording).toMatchObject({ ended: 'full' });
    recorder.discard();
    expect(recorder.recording).toBeUndefined();
  });

  it('records one pad at a time, and nothing it has not seen declared', () => {
    const recorder = new Recorder(new Log());
    expect(recorder.canRecord('engine:abc:7')).toBe(false);
    recorder.connected(engineDevice, state);
    recorder.connected(keyboard, state);
    recorder.start('engine:abc:7');
    expect(recorder.canRecord('keyboard:0')).toBe(false);
    recorder.start('keyboard:0');
    expect(recorder.recording?.device).toBe('engine:abc:7');
  });
});

describe('the recorded source', () => {
  function recording(lines: Record<string, unknown>[], source: SourceKind = 'engine'): string {
    const header = { type: 'recording', format: 1, protocol: PROTOCOL, source, t: 1_000 };
    return (
      [header, ...lines.map((line, i) => ({ seq: i + 1, ...line }))]
        .map((line) => JSON.stringify(line))
        .join('\n') + '\n'
    );
  }
  const device = {
    type: 'device',
    id: 1,
    t: 500,
    bus: 'usb',
    buttons: [{ id: 'south' }],
    axes: [],
    caps: { buttonChanges: { kind: 'complete' }, reportRate: 'none' },
    state: { held: [], axes: [] },
    n: 0,
    stream: 'full'
  };
  const press = (t: number, n: number, value: 0 | 1) => ({
    type: 'batch',
    id: 1,
    n,
    b: [[t, 0, value]],
    a: []
  });

  function open(text: string, name = 'r.jsonl'): { log: Log; source: RecordedSource } {
    vi.setSystemTime(50);
    const log = new Log();
    const source = new RecordedSource({ now: () => Date.now() });
    source.start(log);
    source.open(text, name);
    return { log, source };
  }

  it('plays what came before the recording began at once, and the rest at its pace', () => {
    const { log, source } = open(recording([device, press(900, 0, 1), press(3_000, 1, 0)]));
    // Page time 50 ms is the recording's 1 ms: a time on the recording's clock plays 49 ms later.
    expect(log.calls.map((c) => c.call)).toEqual(['connected', 'input']);
    expect(log.calls[0]).toMatchObject({ state: { t: 49_500 } });
    vi.advanceTimersByTime(1);
    expect(log.calls).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(log.calls).toHaveLength(3);
    expect(log.calls[2]).toMatchObject({ batch: { buttons: [[52_000, 0, 0]] } });
    expect(source.playback).toEqual({ name: 'r.jsonl', state: 'ended' });
    // Its pad stays, as it ended, until the recording is closed.
    source.close();
    expect(log.calls.at(-1)).toMatchObject({ call: 'disconnected', device: 'recorded:1:1' });
    expect(source.playback).toBeUndefined();
  });

  it('plays touch sensor rows at their own pace, as it plays a button’s changes', () => {
    const sensing = {
      ...device,
      capsense: { raw: '[4].5', sensors: ['left_grip'] },
      caps: { ...device.caps, capsense: 'read' },
      state: { ...device.state, capsense: 0 }
    };
    const touched = (t: number, value: number) => ({
      type: 'batch',
      id: 1,
      n: 0,
      b: [],
      a: [],
      k: [[t, value]]
    });
    const { log } = open(recording([sensing, touched(2_000, 1), touched(3_000, 0)]));
    expect(log.calls.map((c) => c.call)).toEqual(['connected']);
    vi.advanceTimersByTime(1);
    expect(log.calls).toHaveLength(2);
    expect(log.calls[1]).toMatchObject({ batch: { capsense: [[51_000, 1]] } });
    vi.advanceTimersByTime(1);
    expect(log.calls).toHaveLength(3);
    expect(log.calls[2]).toMatchObject({ batch: { capsense: [[52_000, 0]] } });
  });

  it('marks its pads as played from it, which take no writes', () => {
    // Every write a source may say it can make, an Xbox pad's trigger motors' among them.
    const caps = { ...device.caps, ...Object.fromEntries(WRITES.map((write) => [write, 'write'])) };
    const { log } = open(recording([{ ...device, caps }]), 'mine.jsonl');
    expect(log.calls[0]).toMatchObject({
      call: 'connected',
      info: {
        id: 'recorded:1:1',
        source: 'engine',
        recording: 'mine.jsonl',
        stream: 'full',
        capabilities: Object.fromEntries(WRITES.map((write) => [write, 'none']))
      }
    });
  });

  it('keeps the details it was saved with while it is open', () => {
    const lines = recording([device]).split('\n');
    const map = { map: { south: 'button1' } };
    const header = { ...JSON.parse(lines[0]), details: 'Controller: a friend’s pad', map };
    const { source } = open([JSON.stringify(header), ...lines.slice(1)].join('\n'));
    expect(source.details).toBe('Controller: a friend’s pad');
    expect(source.map).toEqual(map);
    source.close();
    expect(source.details).toBeUndefined();
    expect(source.map).toBeUndefined();
    // One saved without them has none.
    source.open(recording([device]), 'plain.jsonl');
    expect(source.details).toBeUndefined();
  });

  it('stops at a damaged line, saying after how long', () => {
    const lines = [device, press(2_000, 0, 1), press(2_500, 0, 1)].map((line, i) => ({
      seq: i + 1,
      ...line
    }));
    const { log, source } = open(recording(lines));
    vi.advanceTimersByTime(10);
    // A second press of a held button cannot be.
    expect(log.calls).toHaveLength(2);
    expect(source.playback).toEqual({ name: 'r.jsonl', state: 'damaged', atUs: 1_000 });
  });

  it('stops where a line is missing', () => {
    const text = recording([device, press(2_000, 0, 1)]).replace('"seq":2', '"seq":3');
    const { source } = open(text);
    vi.advanceTimersByTime(10);
    expect(source.playback).toMatchObject({ state: 'damaged' });
  });

  it('refuses a file that is no recording it can play', () => {
    expect(open('{"type":"hello"}\n').source.playback).toEqual({
      name: 'r.jsonl',
      state: 'refused',
      refusal: 'not_recording'
    });
    const newer = JSON.stringify({
      type: 'recording',
      format: 2,
      protocol: PROTOCOL,
      source: 'engine',
      t: 0
    });
    expect(open(newer).source.playback).toMatchObject({ refusal: 'newer_format' });
  });

  it('closes the recording open before it plays another', () => {
    const { log, source } = open(recording([device]));
    source.open(recording([device]), 'second.jsonl');
    expect(log.calls.map((c) => c.call)).toEqual(['connected', 'disconnected', 'connected']);
    expect(log.calls.at(-1)).toMatchObject({
      info: { id: 'recorded:2:1', recording: 'second.jsonl' }
    });
  });
});

describe('a batch split by its reports', () => {
  it('gives each part the changes, rows and readings up to its last report', () => {
    const batch: InputBatch = {
      device: 'webhid:0',
      firstChange: 3,
      buttons: [
        [10, 0, 1],
        [20, 0, 0]
      ],
      axes: [[20, 5]],
      reports: [
        { t: 10, id: 1, data: bytes('') },
        { t: 10, id: 2, data: bytes('') },
        { t: 20, id: 1, data: bytes('') }
      ],
      battery: { t: 20, level: 1, status: 'full' }
    };
    const [first, second] = splitByReport(batch);
    expect(first).toMatchObject({ firstChange: 3, buttons: [[10, 0, 1]], axes: [] });
    expect(first.reports!.map((r) => r.id)).toEqual([1, 2]);
    expect(first.battery).toBeUndefined();
    expect(second).toMatchObject({ firstChange: 4, buttons: [[20, 0, 0]], axes: [[20, 5]] });
    expect(second.battery).toEqual(batch.battery);
  });

  it('leaves a batch with one report of each id whole', () => {
    const batch: InputBatch = {
      device: 'x',
      firstChange: 2,
      buttons: [[10, 0, 1]],
      axes: [
        [10, 1],
        [20, 2]
      ],
      reports: [
        { t: 10, id: 1, data: bytes('') },
        { t: 20, id: 2, data: bytes('') }
      ]
    };
    expect(splitByReport(batch)).toEqual([batch]);
    const none: InputBatch = { device: 'x', firstChange: 0, buttons: [], axes: [] };
    expect(splitByReport(none)).toEqual([none]);
  });

  it("gives each part its own touch and motion rows, as a full report's carry them", () => {
    const report = (t: number) => ({ t, id: 0x31, data: bytes('') });
    const batch: InputBatch = {
      device: 'webhid:0',
      firstChange: 0,
      buttons: [],
      axes: [],
      reports: [report(4), report(8), report(12)],
      touch: [
        [4, 1, 10, 10],
        [12, -1, 10, 10]
      ],
      motion: [
        [4, 1, 2, 3, 4, 5, 6],
        [8, 1, 2, 3, 4, 5, 7],
        [12, 1, 2, 3, 4, 5, 8]
      ]
    };
    const parts = splitByReport(batch);
    expect(parts.map((part) => part.reports!.map((r) => r.t))).toEqual([[4], [8], [12]]);
    expect(parts.map((part) => part.touch?.map((row) => row[0]))).toEqual([[4], undefined, [12]]);
    expect(parts.map((part) => part.motion?.map((row) => row[0]))).toEqual([[4], [8], [12]]);
  });
});

describe('a writer', () => {
  it("keeps the Gamepad API's fractions to 2^-24, far finer than a pad's steps", () => {
    const writer = new RecordingWriter('gamepad', 0, 0);
    // 128 of an 8-bit axis, as Chrome gives it, in 32 bits.
    const value = Math.fround((2 * 128) / 255 - 1);
    writer.connected(gamepad, { t: 0, held: [], axes: [value, 0], changeCount: 0 });
    const device = JSON.parse(writer.text().split('\n')[1]);
    expect(Math.abs(device.state.axes[0] / GAMEPAD_SCALE - value)).toBeLessThanOrEqual(2 ** -25);
  });

  it('keeps every time within what the line parser allows', () => {
    const writer = new RecordingWriter('webhid', 100, 100);
    writer.connected(dualsense, { t: 200, held: [], axes: [128], changeCount: 0 });
    // A row at its declaration's own time comes just after it; a report may share it.
    writer.input({
      device: 'webhid:3',
      firstChange: 0,
      buttons: [],
      axes: [[200, 1]],
      reports: [{ t: 200, id: 1, data: bytes('01') }]
    });
    writer.gap({ device: 'webhid:3', from: 50, to: 40, lost: 'axes' });
    const text = writer.text();
    parseAll(text);
    const lines = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(lines[2]).toMatchObject({ a: [[101, 1]], r: [{ t: 100, id: 1, data: '01' }] });
    expect(lines[3]).toMatchObject({ from: 0, to: 0 });
    expect(lines[3].lost).toBeUndefined();
  });
});

// Recordings of real pads, read in place (shared/fixtures/recordings/README.md): each plays to its
// end, every line accepted.
const fixtures = new URL('../../../../shared/fixtures/recordings/', import.meta.url);
const files = existsSync(fixtures)
  ? readdirSync(fixtures).filter((name) => name.endsWith('.jsonl'))
  : [];
for (const name of files) {
  it(`plays ${name} to its end`, () => {
    const text = readFileSync(new URL(name, fixtures), 'utf8');
    parseAll(text);
    vi.setSystemTime(0);
    const log = new Log();
    const source = new RecordedSource({ now: () => Date.now() });
    source.start(log);
    source.open(text, name);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(source.playback).toEqual({ name, state: 'ended' });
    expect(log.calls.some((c) => c.call === 'connected')).toBe(true);
  });
}
