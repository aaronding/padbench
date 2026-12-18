import { describe, expect, it } from 'vitest';
import type { AxisInfo, DeviceInfo } from './contract';
import { reporter, type Report } from './seen';
import { madeOf, sendMap } from './seen-maps';

// What the website tells padbench.com of the map a player's check of every control or guided
// capture makes, for now (docs/plan.md, Privacy), through the page's reporter: the kind of pad, as
// seen.ts sends it, as a capture named it, with the map and whose numbering it is in, once for each
// map, whatever was sent of the pad before.

const CHROME_ON_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const CHROME_ON_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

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
  axes: Array.from({ length: 6 }, (_, i): AxisInfo => ({
    id: `axis${i}` as const,
    raw: `axis${i}`,
    min: -1,
    max: 1,
    center: 0,
    inverted: false
  })),
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'none' },
  reported: {
    id: 'MOZA R9 Base (Vendor: 346e Product: 0002)',
    mapping: '',
    buttons: 20,
    axes: 6,
    xinput: false
  }
};

describe('sendMap', () => {
  it("sends the map a player's check made of a pad, as a capture's, once for each map", () => {
    const posted: Report[] = [];
    const report = reporter('cn.bing.com', (sent) => posted.push(sent));
    // The pad, sent as numbered as it was seen.
    report(WHEEL);
    const map = { map: { south: 'button1', east: 'button2' }, repeats: ['button7'] } as const;
    const named = { ...WHEEL, buttons: WHEEL.buttons.slice(1), named: 'capture' as const };
    const send = (map: Parameters<typeof madeOf>[1]) =>
      report(named, true, WHEEL, madeOf(named, map, CHROME_ON_WINDOWS));
    // Sent as the capture named it; and the same map with a range, which no check makes, goes
    // without it, and so is not sent again.
    send(map);
    send({ ...map, ranges: { leftx: [0.1, 0.5, 0.9] } });
    // A later check that maps it otherwise sends its map too.
    const more = { map: { ...map.map, start: 'button9' } };
    send(more);
    expect(posted).toEqual([
      expect.objectContaining({ named: 'none' }),
      {
        source: 'gamepad',
        ids: '346e:0002',
        name: 'MOZA R9 Base',
        xinput: false,
        mapping: '',
        buttons: 20,
        axes: 6,
        named: 'capture',
        map,
        numbering: 'hid',
        referrer: 'cn.bing.com'
      },
      expect.objectContaining({ named: 'capture', map: more, numbering: 'hid' })
    ]);
    // Nothing of a recording, or the engine's, in the app.
    report({ ...WHEEL, source: 'engine' }, true, undefined, madeOf(WHEEL, map));
    report({ ...WHEEL, recording: 'pad.json' }, true, undefined, madeOf(WHEEL, map));
    expect(posted).toHaveLength(3);
  });

  it('sends nothing where the page has no reporter, as off padbench.com', () => {
    expect(() => sendMap(undefined, WHEEL, { map: { south: 'button1' } })).not.toThrow();
  });
});

describe('madeOf', () => {
  it('says whose numbering the map is in: padbench’s own through WebHID, or the browser’s', () => {
    const map = { map: { south: 'button1' } };
    const hid: DeviceInfo = { ...WHEEL, id: 'webhid:1', source: 'webhid', reported: undefined };
    expect(madeOf(WHEEL, map, CHROME_ON_WINDOWS).numbering).toBe('hid');
    expect(madeOf(WHEEL, map, CHROME_ON_LINUX).numbering).toBeNull();
    expect(madeOf(hid, map, CHROME_ON_LINUX).numbering).toBe('hid');
  });
});
