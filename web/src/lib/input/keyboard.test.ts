import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, InputBatch, InputSink } from './contract';
import { KeyboardSource } from './keyboard';
import { GP2040_KEYS, assign, cleanMap, keyLabel, loadMap, saveMap } from './keymap';

// Key events faked in Node: the test area is an EventTarget that can be focused and blurred, and
// each event carries the code and time a browser's would.

type Area = EventTarget & { blur(): void; focus(): void };

let clock: number;
let calls: [string, ...unknown[]][];
let doc: { activeElement: unknown };

const sink: InputSink = {
  connected: (device, state) => calls.push(['connected', device, state]),
  changed: (device, state) => calls.push(['changed', device, state]),
  input: (batch) => calls.push(['input', batch]),
  rate: (measurement) => calls.push(['rate', measurement]),
  gap: (gap) => calls.push(['gap', gap]),
  disconnected: (device, t) => calls.push(['disconnected', device, t]),
  status: (kind, status) => calls.push(['status', kind, status])
};

function makeArea(): Area {
  const area = new EventTarget() as Area;
  area.focus = () => {
    doc.activeElement = area;
    area.dispatchEvent(new Event('focus'));
  };
  area.blur = () => {
    if (doc.activeElement !== area) return;
    doc.activeElement = null;
    area.dispatchEvent(new Event('blur'));
  };
  return area;
}

/** Sends a key event at the page time `ms`, and says whether the page took the key. */
function key(area: Area, type: 'keydown' | 'keyup', code: string, ms: number, repeat = false) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, {
    code: { value: code },
    repeat: { value: repeat },
    timeStamp: { value: ms }
  });
  area.dispatchEvent(event);
  return event.defaultPrevented;
}

function of(kind: string) {
  return calls.filter((call) => call[0] === kind);
}

function inputs(): InputBatch[] {
  return of('input').map((call) => call[1] as InputBatch);
}

beforeEach(() => {
  clock = 1000;
  calls = [];
  doc = { activeElement: null };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('performance', { now: () => clock });
});

describe('KeyboardSource', () => {
  function started(map = { dpad_up: 'ArrowUp', south: 'KeyJ', right_trigger: 'KeyX' }) {
    const source = new KeyboardSource();
    source.start(sink);
    const area = makeArea();
    source.listen(area as unknown as HTMLElement);
    source.use(map);
    return { source, area };
  }

  it('declares one keyboard with the mapped controls only, and no key codes', () => {
    started();
    const [, device, state] = of('connected')[0] as [string, DeviceInfo, unknown];
    expect(device).toEqual({
      id: 'keyboard:0',
      source: 'keyboard',
      key: 'keyboard',
      bus: 'unknown',
      buttons: [{ id: 'south' }, { id: 'dpad_up' }],
      axes: [{ id: 'right_trigger', raw: '', min: 0, max: 1, center: 0, inverted: false }],
      capabilities: {
        buttonChanges: { kind: 'complete' },
        reportRate: 'none',
        touch: 'none',
        motion: 'none',
        battery: 'none'
      },
      keyboard: true
    });
    expect(state).toEqual({ t: 1_000_000, held: [], axes: [0], changeCount: 0 });
    expect(JSON.stringify(calls)).not.toMatch(/KeyJ|ArrowUp|KeyX/);
  });

  it('reads mapped keys only while the area has focus, and takes only those', () => {
    const { area } = started();
    // Not focused: a mapped key does nothing, and is left to the page.
    expect(key(area, 'keydown', 'KeyJ', 1001)).toBe(false);
    area.focus();
    expect(key(area, 'keydown', 'KeyJ', 1002)).toBe(true);
    expect(key(area, 'keydown', 'KeyJ', 1003, true)).toBe(true);
    expect(key(area, 'keydown', 'Tab', 1004)).toBe(false);
    expect(key(area, 'keyup', 'KeyJ', 1005)).toBe(true);
    expect(inputs()).toEqual([
      { device: 'keyboard:0', firstChange: 0, buttons: [[1_002_000, 0, 1]], axes: [] },
      { device: 'keyboard:0', firstChange: 1, buttons: [[1_005_000, 0, 0]], axes: [] }
    ]);
  });

  it('moves a trigger from end to end with its key', () => {
    const { area } = started();
    area.focus();
    key(area, 'keydown', 'KeyX', 1002);
    key(area, 'keyup', 'KeyX', 1003);
    expect(inputs().map((batch) => batch.axes)).toEqual([[[1_002_000, 1]], [[1_003_000, 0]]]);
  });

  it('leaves on Escape, releasing held keys after a gap, and counts the time away as one', () => {
    const { area } = started();
    clock = 1001;
    area.focus();
    // From keyboard mode on until the area first had focus, keys went unread.
    expect(of('gap')).toEqual([
      ['gap', { device: 'keyboard:0', from: 1_000_000, to: 1_001_000, lost: 'all' }]
    ]);
    key(area, 'keydown', 'ArrowUp', 1002);
    key(area, 'keydown', 'KeyX', 1003);
    clock = 1004;
    expect(key(area, 'keydown', 'Escape', 1004)).toBe(false);
    expect(doc.activeElement).toBe(null);
    // The keys were not seen let go of: the gap comes first, so no press is timed by them.
    const away = { device: 'keyboard:0', from: 1_004_000, to: 1_004_000, lost: 'all' };
    expect(calls.slice(-3)).toEqual([
      ['gap', away],
      ['input', { device: 'keyboard:0', firstChange: 1, buttons: [[1_004_000, 1, 0]], axes: [] }],
      ['input', { device: 'keyboard:0', firstChange: 2, buttons: [], axes: [[1_004_001, 0]] }]
    ]);
    clock = 1010;
    area.focus();
    expect(of('gap')[2]).toEqual([
      'gap',
      { device: 'keyboard:0', from: 1_004_000, to: 1_010_000, lost: 'all' }
    ]);
  });

  it('keeps times rising, even for an event stamped before the last', () => {
    const { area } = started();
    area.focus();
    key(area, 'keydown', 'KeyJ', 1003);
    key(area, 'keyup', 'KeyJ', 1002);
    const [a, b] = inputs();
    expect(b.buttons[0][0]).toBeGreaterThan(a.buttons[0][0]);
  });

  it('declares the keyboard again under a new id for a new map, and goes when turned off', () => {
    const { source, area } = started();
    area.focus();
    key(area, 'keydown', 'KeyJ', 1002);
    clock = 1003;
    source.use({ north: 'KeyJ' });
    expect(of('disconnected')).toEqual([['disconnected', 'keyboard:0', 1_003_000]]);
    const [, device] = of('connected')[1] as [string, DeviceInfo];
    expect(device.id).toBe('keyboard:1');
    expect(device.buttons).toEqual([{ id: 'north' }]);
    key(area, 'keydown', 'KeyJ', 1004);
    expect(inputs().at(-1)).toEqual({
      device: 'keyboard:1',
      firstChange: 0,
      buttons: [[1_004_000, 0, 1]],
      axes: []
    });
    clock = 1005;
    source.off();
    expect(source.on).toBe(false);
    expect(key(area, 'keydown', 'KeyJ', 1006)).toBe(false);
    expect(of('disconnected').at(-1)).toEqual(['disconnected', 'keyboard:1', 1_005_000]);
  });

  it('releases held keys when its area goes', () => {
    const { source, area } = started();
    const unlisten = source.listen(area as unknown as HTMLElement);
    area.focus();
    key(area, 'keydown', 'ArrowUp', 1002);
    clock = 1003;
    unlisten();
    expect(inputs().at(-1)?.buttons).toEqual([[1_003_000, 1, 0]]);
  });
});

describe('the key map', () => {
  it('moves a key from the control that had it', () => {
    const map = assign({ south: 'KeyJ', east: 'KeyK' }, 'east', 'KeyJ');
    expect(map).toEqual({ east: 'KeyJ' });
    expect(assign(map, 'east', undefined)).toEqual({});
  });

  it('drops unknown controls, unknown keys and a key used twice', () => {
    expect(
      cleanMap({
        south: 'KeyJ',
        east: 'KeyJ',
        west: 'Escape',
        leftx: 'KeyA',
        north: 7,
        start: 'MetaLeft',
        back: 'Digit5'
      })
    ).toEqual({ south: 'KeyJ', back: 'Digit5' });
    expect(cleanMap([])).toEqual({});
    expect(cleanMap(null)).toEqual({});
  });

  it("keeps a map, and starts from GP2040-CE's keys", () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v)
    });
    expect(loadMap()).toEqual(GP2040_KEYS);
    saveMap({ south: 'KeyJ' });
    expect(loadMap()).toEqual({ south: 'KeyJ' });
    store.set('padbench.keyboard', '{not json');
    expect(loadMap()).toEqual(GP2040_KEYS);
  });

  it('shows a key by its layout label, else by what its code names', () => {
    expect(keyLabel('KeyQ', new Map([['KeyQ', 'a']]))).toBe('A');
    expect(keyLabel('KeyQ')).toBe('Q');
    expect(keyLabel('Digit5')).toBe('5');
    expect(keyLabel('ArrowLeft')).toBe('←');
    expect(keyLabel('ShiftLeft')).toBe('ShiftLeft');
  });
});
