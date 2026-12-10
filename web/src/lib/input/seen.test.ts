import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxisInfo, ButtonInfo, DeviceInfo } from './contract';
import { nameControls } from './control-map';
import { REFERRER_KEY, arrival, hostOf, namedOf, reporter, seenOf, type Report } from './seen';

// What the website tells padbench.com of the controllers it sees, for now (docs/plan.md,
// Privacy): the kind of pad, the source reading it and how the page read it, and nothing else,
// once a page load, a pad nothing names only once what could name it has loaded.

const capabilities: DeviceInfo['capabilities'] = {
  buttonChanges: { kind: 'complete' },
  reportRate: 'none'
};

/** An axis as a source declares it, by its id and its range. */
function axis(id: AxisInfo['id'], min: number, max: number): AxisInfo {
  return { id, raw: id, min, max, center: (min + max) / 2, inverted: false };
}

const DUALSENSE: DeviceInfo = {
  id: 'webhid:0',
  source: 'webhid',
  key: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  vendor: 0x054c,
  product: 0x0ce6,
  bus: 'usb',
  buttons: Array.from({ length: 17 }, (_, i) => ({ id: `b${i}` as ButtonInfo['id'] })),
  axes: Array.from({ length: 6 }, (_, i) => axis(`a${i}` as AxisInfo['id'], 0, 255)),
  capabilities
};

/** A pad the Gamepad API numbers, as it reads a wheel base it gives no standard layout. */
const WHEEL: DeviceInfo = {
  id: 'gamepad:1',
  source: 'gamepad',
  key: '346e:0002',
  name: 'MOZA R9 Base',
  vendor: 0x346e,
  product: 0x0002,
  bus: 'unknown',
  buttons: Array.from({ length: 20 }, (_, i) => ({ id: `button${i}` as const })),
  axes: Array.from({ length: 6 }, (_, i) => axis(`axis${i}` as const, -1, 1)),
  capabilities,
  reported: {
    id: 'MOZA R9 Base (Vendor: 346e Product: 0002)',
    mapping: '',
    buttons: 20,
    axes: 6,
    xinput: false
  }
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
  it('sends the kind of pad, by its ids and name, the source reading it and how it read it', () => {
    expect(seenOf(DUALSENSE)).toEqual({
      source: 'webhid',
      ids: '054c:0ce6',
      name: 'DualSense Wireless Controller',
      xinput: false,
      mapping: null,
      buttons: 17,
      axes: 6,
      named: 'source'
    });
  });

  it('sends an XInput pad as one, with neither ids nor a name', () => {
    expect(seenOf(XINPUT)).toEqual({
      source: 'gamepad',
      ids: null,
      name: null,
      xinput: true,
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      named: 'source'
    });
  });

  it("sends the browser's layout and counts of a pad it numbers, and that nothing named it", () => {
    expect(seenOf(WHEEL)).toMatchObject({ mapping: '', buttons: 20, axes: 6, named: 'none' });
    expect(seenOf({ ...WHEEL, named: 'record' })?.named).toBe('record');
  });

  it("sends a WebHID pad's counts as its decoder declared them, whatever a map makes of them", () => {
    // A generic pad of 12 buttons and 4 axes, whose map makes two buttons its triggers, axes, and
    // leaves out one that repeats another.
    const declared: DeviceInfo = {
      ...DUALSENSE,
      key: '0079:0006',
      vendor: 0x0079,
      product: 0x0006,
      buttons: Array.from({ length: 12 }, (_, i) => ({ id: `button${i}` as const })),
      axes: Array.from({ length: 4 }, (_, i) => axis(`axis${i}` as const, 0, 255))
    };
    const map = { map: { a: 'button0', left_trigger: 'button6', right_trigger: 'button7' } };
    const naming = nameControls(declared, { ...map, repeats: ['button11'] })!;
    const named: DeviceInfo = { ...declared, ...naming, named: 'ids' };
    expect([named.buttons.length, named.axes.length]).toEqual([9, 6]);
    expect(seenOf(named, declared)).toMatchObject({ buttons: 12, axes: 4, named: 'ids' });
    // Through the Gamepad API the browser's own counts go, whichever is given.
    expect(seenOf({ ...WHEEL, named: 'sdl' }, declared)).toMatchObject({ buttons: 20, axes: 6 });
  });

  it('sends nothing else, not even what the browser said of the pad', () => {
    const seen = seenOf(XINPUT);
    expect(Object.keys(seen ?? {})).toEqual([
      'source',
      'ids',
      'name',
      'xinput',
      'mapping',
      'buttons',
      'axes',
      'named'
    ]);
    expect(JSON.stringify(seen)).not.toContain('Xbox 360');
  });

  it("sends an XInput pad Edge names in Windows' language as one too", () => {
    const chinese: DeviceInfo = {
      ...XINPUT,
      reported: { ...XINPUT.reported!, id: '支持 Windows 的 XBOX 360 手柄 (STANDARD GAMEPAD)' }
    };
    const seen = seenOf(chinese);
    expect(seen).toMatchObject({ source: 'gamepad', ids: null, name: null, xinput: true });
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

  it('cuts a name and a mapping to the longest the Worker takes', () => {
    expect(seenOf({ ...DUALSENSE, name: 'x'.repeat(200) })?.name).toHaveLength(128);
    const reported = { ...WHEEL.reported!, mapping: 'x'.repeat(40) };
    expect(seenOf({ ...WHEEL, reported })?.mapping).toHaveLength(16);
  });
});

describe('namedOf', () => {
  it('says what named the controls: the source, the map that did, or nothing yet', () => {
    expect(namedOf(DUALSENSE)).toBe('source');
    expect(namedOf(XINPUT)).toBe('source');
    expect(namedOf(WHEEL)).toBe('none');
    expect(namedOf({ ...WHEEL, named: 'ids' })).toBe('ids');
    expect(namedOf({ ...WHEEL, named: 'capture' })).toBe('capture');
  });
});

describe('reporter', () => {
  it('sends each kind of pad once a page load, through each source', () => {
    const posted: Report[] = [];
    const report = reporter('cn.bing.com', (sent) => posted.push(sent));
    report(DUALSENSE);
    // The same pad come back, and a second one of its kind.
    report({ ...DUALSENSE, id: 'webhid:1' });
    report({ ...DUALSENSE, id: 'webhid:2' });
    // The same pad through the Gamepad API.
    report({ ...DUALSENSE, id: 'gamepad:0', source: 'gamepad' });
    report(XINPUT);
    // A pad a map names after it was sent as numbered.
    report(WHEEL);
    report({ ...WHEEL, named: 'sdl' });
    report({ ...XINPUT, id: 'keyboard:0', source: 'keyboard', keyboard: true });
    expect(posted.map(({ source, ids, named }) => `${source} ${ids} ${named}`)).toEqual([
      'webhid 054c:0ce6 source',
      'gamepad 054c:0ce6 source',
      'gamepad null source',
      'gamepad 346e:0002 none'
    ]);
    // Each with the site that led to padbench.
    expect(posted.map(({ referrer }) => referrer)).toEqual(Array(4).fill('cn.bing.com'));
  });

  it('holds a pad nothing names until what could name it has loaded, and sends it as named', () => {
    const posted: Report[] = [];
    const report = reporter(null, (sent) => posted.push(sent));
    // Before the models and the later parts: a pad its source names goes at once, and one only
    // numbered waits.
    report(WHEEL, false);
    report(DUALSENSE, false);
    expect(posted.map(({ ids, named }) => `${ids} ${named}`)).toEqual(['054c:0ce6 source']);
    // SDL_GameControllerDB's mapping names it as they load, and it goes so, once.
    report({ ...WHEEL, named: 'sdl' }, false);
    report({ ...WHEEL, named: 'sdl' }, true);
    report.flush();
    expect(posted.map(({ ids, named }) => `${ids} ${named}`)).toEqual([
      '054c:0ce6 source',
      '346e:0002 sdl'
    ]);
  });

  it('sends a reading with the counts of the pad as its source declared it', () => {
    const posted: Report[] = [];
    const report = reporter(null, (sent) => posted.push(sent));
    const declared = { ...DUALSENSE, key: '0079:0006', vendor: 0x0079, product: 0x0006 };
    report({ ...declared, buttons: declared.buttons.slice(2), named: 'sdl' }, true, declared);
    expect(posted.map(({ buttons, axes, named }) => [buttons, axes, named])).toEqual([
      [17, 6, 'sdl']
    ]);
  });

  it('sends a pad nothing names as numbered once all has loaded, or as the page is left', () => {
    const posted: Report[] = [];
    const report = reporter(null, (sent) => posted.push(sent));
    report(WHEEL, false);
    report(WHEEL, false);
    expect(posted).toEqual([]);
    report(WHEEL, true);
    expect(posted.map(({ named }) => named)).toEqual(['none']);

    // One still waiting as the page is left goes as it stands, and no more after.
    const left: Report[] = [];
    const leaving = reporter(null, (sent) => left.push(sent));
    leaving(WHEEL, false);
    leaving.flush();
    leaving.flush();
    leaving({ ...WHEEL, named: 'sdl' }, true);
    expect(left.map(({ named }) => named)).toEqual(['none']);
  });

  it('sends what it is given as it is, once, as of a headset the page set aside', () => {
    const posted: Report[] = [];
    const report = reporter(null, (sent) => posted.push(sent));
    const headset = {
      source: 'gamepad',
      ids: '03f0:05b7',
      name: 'HyperX Cloud III Wireless',
      xinput: false,
      mapping: '',
      buttons: 7,
      axes: 0,
      named: 'headset'
    } as const;
    report(headset);
    report({ ...headset });
    expect(posted).toEqual([{ ...headset, referrer: null }]);
  });

  it('sends a kind again when it is next seen, where its post did not arrive', async () => {
    const posted: Report[] = [];
    let arrives = false;
    let t = 0;
    const report = reporter(
      null,
      (sent) => {
        posted.push(sent);
        return Promise.resolve(arrives);
      },
      () => t
    );
    /** Lets the post's answer be taken. */
    const answered = () => new Promise((resolve) => setTimeout(resolve));
    report(DUALSENSE);
    report(DUALSENSE);
    expect(posted).toHaveLength(1);
    await answered();
    // Seen again too soon, as a headset is twice a second, then once the wait has passed.
    t = 29_000;
    report(DUALSENSE);
    expect(posted).toHaveLength(1);
    t = 30_000;
    report(DUALSENSE);
    expect(posted).toHaveLength(2);
    await answered();
    // The third is the last, whether or not it arrives.
    t = 60_000;
    report(DUALSENSE);
    await answered();
    t = 600_000;
    report(DUALSENSE);
    expect(posted).toHaveLength(3);

    // One that arrives is sent no more.
    arrives = true;
    report(XINPUT);
    await answered();
    t = 900_000;
    report(XINPUT);
    expect(posted).toHaveLength(4);
  });

  it('takes a failed request or a failing Worker as not arrived, and any other answer as final', async () => {
    const answers: (number | 'offline')[] = ['offline', 503, 429, 400, 204];
    const fetch = vi.fn(() => {
      const answer = answers.shift();
      return answer === 'offline' || answer === undefined
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve({ status: answer });
    });
    vi.stubGlobal('fetch', fetch);
    let t = 0;
    const report = reporter(null, undefined, () => t);
    const pad = (n: number) => ({ ...DUALSENSE, name: `Pad ${n}` });
    const again = async (n: number) => {
      report(pad(n));
      await new Promise((resolve) => setTimeout(resolve));
      t += 30_000;
      report(pad(n));
      await new Promise((resolve) => setTimeout(resolve));
    };
    // Offline, then a 503: sent again, which a 429 answers, and that is final.
    await again(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    t += 30_000;
    report(pad(0));
    await new Promise((resolve) => setTimeout(resolve));
    expect(fetch).toHaveBeenCalledTimes(3);
    t += 30_000;
    report(pad(0));
    expect(fetch).toHaveBeenCalledTimes(3);
    // A 400 and a 204 are each final.
    await again(1);
    await again(2);
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('posts it to padbench.com as JSON, and lets a failure pass', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetch);
    reporter(null)(DUALSENSE);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/seen', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...seenOf(DUALSENSE), referrer: null }),
      keepalive: true
    });
    // The rejection is caught: an unhandled one would fail the test run.
    await Promise.resolve();
  });
});

describe('hostOf', () => {
  it('is the host of the site alone, without its page or what was searched for', () => {
    expect(hostOf('https://cn.bing.com/search?q=%E6%89%8B%E6%9F%84', 'padbench.com')).toBe(
      'cn.bing.com'
    );
    expect(hostOf('https://WWW.Baidu.com/', 'padbench.com')).toBe('www.baidu.com');
    expect(hostOf('http://localhost:5173/x', 'padbench.com')).toBe('localhost');
    expect(hostOf('android-app://com.google.android.gm', 'padbench.com')).toBe(
      'com.google.android.gm'
    );
  });

  it('is nothing for no referrer, one that is no address, and padbench itself', () => {
    expect(hostOf('', 'padbench.com')).toBeNull();
    expect(hostOf('about:blank', 'padbench.com')).toBeNull();
    expect(hostOf('not an address', 'padbench.com')).toBeNull();
    expect(hostOf('https://padbench.com/about', 'padbench.com')).toBeNull();
    expect(hostOf('https://[2001:db8::1]/', 'padbench.com')).toBeNull();
  });
});

describe('arrival', () => {
  /** A page of padbench.com's with `referrer`, in a tab that keeps `kept`, or refuses to. */
  function page(referrer: string, kept: Map<string, string> | 'blocked') {
    const blocked = () => {
      throw new Error('Storage is blocked');
    };
    vi.stubGlobal('document', { referrer });
    vi.stubGlobal('location', { hostname: 'padbench.com' });
    vi.stubGlobal(
      'sessionStorage',
      kept === 'blocked'
        ? { getItem: blocked, setItem: blocked }
        : {
            getItem: (key: string) => kept.get(key) ?? null,
            setItem: (key: string, value: string) => kept.set(key, value)
          }
    );
  }

  it('is the site the page came from, which the tab keeps for its later pages', () => {
    const tab = new Map<string, string>();
    page('https://cn.bing.com/', tab);
    expect(arrival()).toBe('cn.bing.com');
    // A page the language picker reloaded, or one of padbench's own that led here.
    page('', tab);
    expect(arrival()).toBe('cn.bing.com');
    page('https://padbench.com/', tab);
    expect(arrival()).toBe('cn.bing.com');
    // Another site's link, followed in the same tab.
    page('https://www.baidu.com/', tab);
    expect(arrival()).toBe('www.baidu.com');
  });

  it('is the one static/language.js kept, on the page it went to', () => {
    page('', new Map([[REFERRER_KEY, 'https://cn.bing.com/']]));
    expect(arrival()).toBe('cn.bing.com');
  });

  it('is nothing where there was none, and this page’s own where storage is blocked', () => {
    page('', new Map());
    expect(arrival()).toBeNull();
    page('', 'blocked');
    expect(arrival()).toBeNull();
    page('https://cn.bing.com/', 'blocked');
    expect(arrival()).toBe('cn.bing.com');
  });
});
