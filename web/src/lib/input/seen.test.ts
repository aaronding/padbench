import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo } from './contract';
import { reporter, seenOf, type Seen } from './seen';

// What the website tells padbench.com of the controllers it sees, for now (docs/plan.md,
// Privacy): the kind of pad and the source reading it, and nothing else, once a page load.

const capabilities: DeviceInfo['capabilities'] = {
  buttonChanges: { kind: 'complete' },
  reportRate: 'none'
};

const DUALSENSE: DeviceInfo = {
  id: 'webhid:0',
  source: 'webhid',
  key: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  vendor: 0x054c,
  product: 0x0ce6,
  bus: 'usb',
  buttons: [],
  axes: [],
  capabilities
};

/** A wired Xbox pad, as Chrome reads it on Windows: no ids, no name. */
const XINPUT: DeviceInfo = {
  id: 'gamepad:0',
  source: 'gamepad',
  key: 'unknown',
  bus: 'unknown',
  buttons: [],
  axes: [],
  capabilities,
  reported: {
    id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
    mapping: 'standard',
    buttons: 17,
    axes: 4,
    xinput: true
  }
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('seenOf', () => {
  it('sends the kind of pad, by its ids and name, and the source reading it', () => {
    expect(seenOf(DUALSENSE)).toEqual({
      source: 'webhid',
      ids: '054c:0ce6',
      name: 'DualSense Wireless Controller',
      xinput: false
    });
  });

  it('sends an XInput pad as one, with neither ids nor a name', () => {
    expect(seenOf(XINPUT)).toEqual({ source: 'gamepad', ids: null, name: null, xinput: true });
  });

  it('sends nothing else, not even what the browser said of the pad', () => {
    const seen = seenOf(XINPUT);
    expect(Object.keys(seen ?? {})).toEqual(['source', 'ids', 'name', 'xinput']);
    expect(JSON.stringify(seen)).not.toContain('Xbox 360');
  });

  it("sends an XInput pad Edge names in Windows' language as one too", () => {
    const chinese: DeviceInfo = {
      ...XINPUT,
      reported: { ...XINPUT.reported!, id: '支持 Windows 的 XBOX 360 手柄 (STANDARD GAMEPAD)' }
    };
    const seen = seenOf(chinese);
    expect(seen).toEqual({ source: 'gamepad', ids: null, name: null, xinput: true });
    expect(JSON.stringify(seen)).not.toContain('XBOX 360');
  });

  it('sends nothing of the keyboard, a recording or the engine', () => {
    const keyboard: DeviceInfo = {
      ...XINPUT,
      id: 'keyboard:0',
      source: 'keyboard',
      keyboard: true
    };
    expect(seenOf(keyboard)).toBeUndefined();
    expect(seenOf({ ...DUALSENSE, recording: 'dualsense.jsonl' })).toBeUndefined();
    expect(seenOf({ ...DUALSENSE, id: 'engine:1:0', source: 'engine' })).toBeUndefined();
  });

  it('cuts a name to the longest the Worker takes', () => {
    expect(seenOf({ ...DUALSENSE, name: 'x'.repeat(200) })?.name).toHaveLength(128);
  });
});

describe('reporter', () => {
  it('sends each kind of pad once a page load, through each source', () => {
    const posted: Seen[] = [];
    const report = reporter((seen) => posted.push(seen));
    report(DUALSENSE);
    // The same pad come back, and a second one of its kind.
    report({ ...DUALSENSE, id: 'webhid:1' });
    report({ ...DUALSENSE, id: 'webhid:2' });
    // The same pad through the Gamepad API.
    report({ ...DUALSENSE, id: 'gamepad:0', source: 'gamepad' });
    report(XINPUT);
    report({ ...XINPUT, id: 'keyboard:0', source: 'keyboard', keyboard: true });
    expect(posted.map(({ source, ids }) => `${source} ${ids}`)).toEqual([
      'webhid 054c:0ce6',
      'gamepad 054c:0ce6',
      'gamepad null'
    ]);
  });

  it('posts it to padbench.com as JSON, and lets a failure pass', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetch);
    reporter()(DUALSENSE);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/seen', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(seenOf(DUALSENSE))
    });
    // The rejection is caught: an unhandled one would fail the test run.
    await Promise.resolve();
  });
});
