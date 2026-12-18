import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  controllersOf,
  devicesOf,
  isReturned,
  mapsOf,
  networkOf,
  readingOf,
  referrerOf,
  since,
  startOf,
  tally,
  trendOf,
  unmappedOf,
  visitorsOf,
  type SeenRow
} from './devices.ts';

// What `just seen` makes of the controllers seen: the visitors and devices that sent them, and how
// many count each thing.

/** A row seen through the Gamepad API, as `just seen` reads it, with what `row` changes. */
function seen(received: string, row: Partial<SeenRow> = {}): SeenRow {
  return {
    received,
    source: 'gamepad',
    ids: '0955:7214',
    name: 'NVIDIA Corporation NVIDIA Controller v01.04',
    xinput: 0,
    mapping: 'standard',
    buttons: 17,
    axes: 4,
    named: 'source',
    map: null,
    numbering: null,
    referrer: null,
    ip: '108.53.8.143',
    browser: 'Chrome',
    system: 'Android',
    country: 'US',
    city: 'Irvington',
    network: null,
    ...row
  };
}

describe('networkOf', () => {
  it('keeps an IPv4 address whole, since a home shares one', () => {
    assert.equal(networkOf('108.53.8.143'), '108.53.8.143');
  });

  it('takes an IPv6 address’s first four groups, written the same however the address is', () => {
    assert.equal(networkOf('2a00:8c40:f1a1:8a4e::dfc1:8a4e'), '2a00:8c40:f1a1:8a4e::/64');
    assert.equal(networkOf('2A00:8C40:F1A1:8A4E:1:2:3:4'), '2a00:8c40:f1a1:8a4e::/64');
    assert.equal(networkOf('2001:0db8:0000:0001:0000:0000:0000:0001'), '2001:db8:0:1::/64');
    assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
  });
});

describe('visitorsOf', () => {
  it('groups reloads and different browsers at the same IPv4 address into one visitor', () => {
    const visitors = visitorsOf([
      seen('2026-11-22T15:48:00.000Z', { browser: 'Firefox', system: 'Windows' }),
      seen('2026-11-22T15:46:00.000Z'),
      seen('2026-11-22T15:42:00.000Z')
    ]);
    assert.equal(visitors.length, 1);
    assert.equal(visitors[0].rows.length, 3);
    assert.equal(visitors[0].address, '108.53.8.143');
    // Oldest first.
    assert.equal(visitors[0].rows[0].received, '2026-11-22T15:42:00.000Z');
  });

  it('groups an IPv6 /64 into one visitor regardless of browser, and separates other /64s', () => {
    const visitors = visitorsOf([
      seen('2026-11-20T10:00:00.000Z', { ip: '2a00:8c40:f1a1:8a4e::dfc1:8a4e' }),
      seen('2026-11-21T10:00:00.000Z', { ip: '2a00:8c40:f1a1:8a4e:9:8:7:6' }),
      seen('2026-11-21T10:05:00.000Z', { ip: '2a00:8c40:f1a1:8a4e:9:8:7:6', browser: 'Firefox' }),
      seen('2026-11-21T10:06:00.000Z', { ip: '2a00:8c40:f1a1:8a4f::1' })
    ]);
    assert.deepEqual(
      visitors.map(({ number, address, rows }) => [number, address, rows.length]),
      [
        [1, '2a00:8c40:f1a1:8a4e::/64', 3],
        [2, '2a00:8c40:f1a1:8a4f::/64', 1]
      ]
    );
  });

  it('numbers visitors by when each was first seen, and makes each row without an address one', () => {
    const visitors = visitorsOf([
      seen('2026-11-22T09:00:00.000Z', { ip: '203.0.113.7' }),
      seen('2026-11-17T00:55:00.000Z', { ip: null, browser: null, system: null }),
      seen('2026-11-17T00:56:00.000Z', { ip: null, browser: null, system: null }),
      seen('2026-11-21T09:00:00.000Z', { ip: '203.0.113.7' })
    ]);
    assert.deepEqual(
      visitors.map(({ number, address, rows }) => [
        number,
        address,
        rows.map((row) => row.received)
      ]),
      [
        [1, null, ['2026-11-17T00:55:00.000Z']],
        [2, null, ['2026-11-17T00:56:00.000Z']],
        [3, '203.0.113.7', ['2026-11-21T09:00:00.000Z', '2026-11-22T09:00:00.000Z']]
      ]
    );
  });
});

describe('isReturned', () => {
  it('marks a visitor returned across all rows only when seen on more than one UTC day', () => {
    const [sameDay, multiDay] = visitorsOf([
      seen('2026-12-01T08:00:00.000Z'),
      seen('2026-12-01T23:59:00.000Z'),
      seen('2026-12-01T23:59:00.000Z', { ip: '203.0.113.9' }),
      seen('2026-12-02T00:01:00.000Z', { ip: '203.0.113.9' })
    ]);
    assert.equal(isReturned(sameDay), false);
    assert.equal(isReturned(multiDay), true);
  });

  it('marks a visitor returned in a window only when first seen before it', () => {
    const visitors = since(
      visitorsOf([
        seen('2026-12-01T08:00:00.000Z'),
        seen('2026-12-05T08:00:00.000Z'),
        seen('2026-12-03T08:00:00.000Z', { ip: '203.0.113.9' }),
        seen('2026-12-05T09:00:00.000Z', { ip: '203.0.113.9' })
      ]),
      '2026-12-03'
    );
    assert.equal(isReturned(visitors[0], '2026-12-03'), true);
    assert.equal(isReturned(visitors[1], '2026-12-03'), false);
  });
});

describe('devicesOf', () => {
  it('makes one device of one person reloading the page', () => {
    const devices = devicesOf([
      seen('2026-11-22T15:48:00.000Z'),
      seen('2026-11-22T15:46:00.000Z'),
      seen('2026-11-22T15:42:00.000Z')
    ]);
    assert.equal(devices.length, 1);
    assert.equal(devices[0].rows.length, 3);
    assert.equal(devices[0].address, '108.53.8.143');
    // Oldest first.
    assert.equal(devices[0].rows[0].received, '2026-11-22T15:42:00.000Z');
  });

  it('makes one device of a home’s IPv6 addresses, but not of its other browsers', () => {
    const devices = devicesOf([
      seen('2026-11-20T10:00:00.000Z', { ip: '2a00:8c40:f1a1:8a4e::dfc1:8a4e' }),
      seen('2026-11-21T10:00:00.000Z', { ip: '2a00:8c40:f1a1:8a4e:9:8:7:6' }),
      seen('2026-11-21T10:05:00.000Z', { ip: '2a00:8c40:f1a1:8a4e:9:8:7:6', browser: 'Firefox' }),
      seen('2026-11-21T10:06:00.000Z', { ip: '2a00:8c40:f1a1:8a4f::1' })
    ]);
    assert.deepEqual(
      devices.map(({ number, address, rows }) => [number, address, rows.length]),
      [
        [1, '2a00:8c40:f1a1:8a4e::/64', 2],
        [2, '2a00:8c40:f1a1:8a4e::/64', 1],
        [3, '2a00:8c40:f1a1:8a4f::/64', 1]
      ]
    );
  });

  it('numbers devices by when each was first seen, and makes each row without an address one', () => {
    const devices = devicesOf([
      seen('2026-11-22T09:00:00.000Z', { ip: '203.0.113.7' }),
      seen('2026-11-17T00:55:00.000Z', { ip: null, browser: null, system: null }),
      seen('2026-11-17T00:56:00.000Z', { ip: null, browser: null, system: null }),
      seen('2026-11-21T09:00:00.000Z', { ip: '203.0.113.7' })
    ]);
    assert.deepEqual(
      devices.map(({ number, address, rows }) => [
        number,
        address,
        rows.map((row) => row.received)
      ]),
      [
        [1, null, ['2026-11-17T00:55:00.000Z']],
        [2, null, ['2026-11-17T00:56:00.000Z']],
        [3, '203.0.113.7', ['2026-11-21T09:00:00.000Z', '2026-11-22T09:00:00.000Z']]
      ]
    );
  });
});

describe('controllersOf', () => {
  it('knows a pad by its ids where it has them, and calls it by its first name seen', () => {
    const rows = [
      seen('2026-11-22T15:42:00.000Z'),
      seen('2026-11-22T15:43:00.000Z', { name: 'NVIDIA Controller' }),
      seen('2026-11-22T15:44:00.000Z', { ids: null, name: null, xinput: 1 }),
      seen('2026-11-22T15:45:00.000Z', { ids: '2dc8:6012', name: null })
    ];
    const { kindOf, labelOf } = controllersOf(rows);
    assert.deepEqual(
      rows.map((row) => [kindOf(row), labelOf(kindOf(row))]),
      [
        ['0955:7214', 'NVIDIA Corporation NVIDIA Controller v01.04'],
        ['0955:7214', 'NVIDIA Corporation NVIDIA Controller v01.04'],
        ['xinput', 'an XInput pad'],
        ['2dc8:6012', '2dc8:6012']
      ]
    );
  });

  it('calls a pad whose first row gives no name by the first name a later one gives', () => {
    const pro = { ids: '057e:2009' };
    const rows = [
      seen('2026-11-17T03:47:00.000Z', { ...pro, name: null }),
      seen('2026-11-18T06:25:00.000Z', { ...pro, name: 'Wireless Gamepad' }),
      seen('2026-11-18T06:48:00.000Z', { ...pro, name: 'Pro Controller' }),
      seen('2026-11-19T00:00:00.000Z', { ids: '1234:abcd', name: null }),
      seen('2026-11-19T00:01:00.000Z', { ids: null, name: null, xinput: 1 })
    ];
    const { kindOf, labelOf } = controllersOf(rows);
    assert.deepEqual(
      rows.map((row) => labelOf(kindOf(row))),
      ['Wireless Gamepad', 'Wireless Gamepad', 'Wireless Gamepad', '1234:abcd', 'an XInput pad']
    );
  });

  it('knows a pad Safari names without ids by the ids its name has elsewhere, only where one', () => {
    const rows = [
      seen('2026-11-22T15:42:00.000Z', { ids: '054c:0ce6', name: 'DualSense Wireless Controller' }),
      seen('2026-11-22T15:43:00.000Z', { ids: null, name: 'DualSense Wireless Controller' }),
      // A name two kinds of pad report says nothing of which this is.
      seen('2026-11-22T15:44:00.000Z', { ids: '054c:05c4', name: 'Wireless Controller' }),
      seen('2026-11-22T15:45:00.000Z', { ids: '054c:09cc', name: 'Wireless Controller' }),
      seen('2026-11-22T15:46:00.000Z', { ids: null, name: 'Wireless Controller' })
    ];
    const { kindOf } = controllersOf(rows);
    assert.deepEqual(rows.map(kindOf), [
      '054c:0ce6',
      '054c:0ce6',
      '054c:05c4',
      '054c:09cc',
      'Wireless Controller'
    ]);
  });
});

describe('readingOf', () => {
  it('says nothing of a pad its source named, or a row from before the page said', () => {
    assert.equal(readingOf(seen('2026-11-22T15:42:00.000Z')), undefined);
    const before = { mapping: null, buttons: null, axes: null, named: null };
    assert.equal(readingOf(seen('2026-11-22T15:42:00.000Z', before)), undefined);
  });

  it('says a pad the page could only number was, with its layout and counts', () => {
    const base = { ids: '346e:0002', name: 'MOZA R9 Base', named: 'none' };
    assert.equal(
      readingOf(seen('2026-11-22T15:42:00.000Z', { ...base, mapping: '', buttons: 20, axes: 6 })),
      'unmapped, 20 buttons and 6 axes'
    );
    assert.equal(
      readingOf(seen('2026-11-22T15:42:00.000Z', { ...base, mapping: null, buttons: 12, axes: 6 })),
      'unmapped, 12 buttons and 6 axes'
    );
    assert.equal(
      readingOf(seen('2026-11-22T15:42:00.000Z', { ...base, buttons: 18, axes: 4 })),
      'numbered, 18 buttons and 4 axes'
    );
  });

  it('says a device the page set aside as no controller is a headset', () => {
    const headset = { ids: '03f0:05b7', name: 'HyperX Cloud III Wireless', named: 'headset' };
    assert.equal(
      readingOf(seen('2026-11-22T15:42:00.000Z', { ...headset, mapping: '', buttons: 7, axes: 0 })),
      'a headset'
    );
  });

  it('names the map that named a pad', () => {
    const at = '2026-11-22T15:42:00.000Z';
    assert.equal(readingOf(seen(at, { named: 'record' })), 'named by its record');
    assert.equal(readingOf(seen(at, { named: 'ids' })), 'named by its ids');
    assert.equal(readingOf(seen(at, { named: 'capture' })), 'named by a capture');
    assert.equal(readingOf(seen(at, { named: 'sdl' })), 'named by SDL_GameControllerDB');
    assert.equal(readingOf(seen(at, { named: 'later' })), 'named by later');
  });

  it("says a row sent a player's map, which is unverified", () => {
    const map = '{"map":{"south":"button1"}}';
    const sent = { named: 'capture', map, numbering: 'hid' };
    assert.equal(
      readingOf(seen('2026-11-22T15:42:00.000Z', sent)),
      "sent a player's map, unverified"
    );
  });
});

describe('tally', () => {
  it('counts each device once for each different thing, most first', () => {
    const devices = devicesOf([
      seen('2026-11-22T15:42:00.000Z'),
      seen('2026-11-22T15:43:00.000Z', { source: 'webhid' }),
      seen('2026-11-22T15:44:00.000Z'),
      seen('2026-11-22T16:00:00.000Z', { ip: '203.0.113.7', browser: 'Edge', system: 'Windows' })
    ]);
    assert.deepEqual(
      tally(devices, (device) => device.rows.map((row) => row.source)),
      [
        ['gamepad', 2],
        ['webhid', 1]
      ]
    );
    assert.deepEqual(
      tally(devices, (device) => [device.rows[0].system ?? '?']),
      [
        ['Android', 1],
        ['Windows', 1]
      ]
    );
  });
});

describe('referrerOf', () => {
  const at = '2026-11-28T10:00:00.000Z';
  const later = '2026-11-28T10:05:00.000Z';
  const device = (...rows: SeenRow[]) => devicesOf(rows)[0];

  it('is the first site a device’s rows name', () => {
    const rows = [seen(at, { referrer: 'cn.bing.com' }), seen(later, { referrer: 'baidu.com' })];
    assert.equal(referrerOf(device(...rows)), 'cn.bing.com');
    // A page reloaded by the language picker names none, and the first still stands.
    assert.equal(
      referrerOf(device(seen(at, { referrer: '' }), seen(later, { referrer: 'baidu.com' }))),
      'baidu.com'
    );
  });

  it('is none where the browser named none, and nothing from before it was sent', () => {
    assert.equal(referrerOf(device(seen(at, { referrer: '' }))), 'none');
    assert.equal(referrerOf(device(seen(at))), undefined);
  });
});

describe('since', () => {
  it('keeps the rows from a time on, and each device’s number and when it was first seen', () => {
    const devices = since(
      devicesOf([
        seen('2026-12-01T08:00:00.000Z'),
        seen('2026-12-02T08:00:00.000Z', { ip: '203.0.113.9' }),
        seen('2026-12-03T08:00:00.000Z', { ip: '203.0.113.9' }),
        seen('2026-12-03T09:00:00.000Z', { ip: '203.0.113.10' })
      ]),
      '2026-12-03'
    );
    assert.deepEqual(
      devices.map((device) => [device.number, device.first.slice(0, 10), device.rows.length]),
      [
        [2, '2026-12-02', 1],
        [3, '2026-12-03', 1]
      ]
    );
  });
});

describe('startOf', () => {
  it('gives a time’s day, or the Monday of its week, across the end of a month', () => {
    assert.equal(startOf('2026-12-06T23:59:59.000Z', 'day'), '2026-12-06');
    // A Sunday, a Monday and a Tuesday.
    assert.equal(startOf('2026-12-06T23:59:59.000Z', 'week'), '2026-11-30');
    assert.equal(startOf('2026-12-07T00:00:00.000Z', 'week'), '2026-12-07');
    assert.equal(startOf('2026-12-01T12:00:00.000Z', 'week'), '2026-11-30');
  });
});

describe('trendOf', () => {
  const none = new Map();

  it('counts each visitor and device once on each day they sent a row, oldest first', () => {
    const rows = [
      seen('2026-12-02T23:59:59.000Z', { ip: '203.0.113.9' }),
      seen('2026-12-02T08:00:00.000Z'),
      seen('2026-12-01T09:00:00.000Z', { browser: 'Firefox' }),
      seen('2026-12-01T08:00:00.000Z')
    ];
    const days = trendOf(visitorsOf(rows), 'day', { other: devicesOf(rows) });
    assert.deepEqual(days, [
      { start: '2026-12-01', count: 1, newcomers: 1, other: 2, rows: 2, by: none },
      { start: '2026-12-02', count: 2, newcomers: 1, other: 2, rows: 2, by: none }
    ]);
  });

  it('gives the days between that saw nothing, across the end of a month', () => {
    const days = trendOf(
      visitorsOf([seen('2026-12-01T00:00:00.000Z'), seen('2026-11-29T12:00:00.000Z')]),
      'day'
    );
    assert.deepEqual(
      days.map((day) => [day.start, day.rows]),
      [
        ['2026-11-29', 1],
        ['2026-11-30', 0],
        ['2026-12-01', 1]
      ]
    );
  });

  it('counts by week, each named by its Monday, a visitor new only in its first', () => {
    const weeks = trendOf(
      visitorsOf([
        seen('2026-11-25T08:00:00.000Z'),
        seen('2026-12-08T08:00:00.000Z'),
        seen('2026-12-09T08:00:00.000Z'),
        seen('2026-12-09T09:00:00.000Z', { ip: '203.0.113.9' })
      ]),
      'week'
    );
    assert.deepEqual(
      weeks.map((week) => [week.start, week.count, week.newcomers, week.rows]),
      [
        ['2026-11-23', 1, 1, 1],
        ['2026-11-30', 0, 0, 0],
        ['2026-12-07', 2, 1, 3]
      ]
    );
  });

  it('still calls a visitor new on its first day once its rows are narrowed to later ones', () => {
    const visitors = visitorsOf([
      seen('2026-12-01T08:00:00.000Z'),
      seen('2026-12-02T08:00:00.000Z')
    ]);
    const [day] = trendOf(since(visitors, '2026-12-02'), 'day');
    assert.deepEqual([day.start, day.count, day.newcomers], ['2026-12-02', 1, 0]);
  });

  it('counts a visitor once for each different value its rows give on a day', () => {
    const days = trendOf(
      visitorsOf([
        seen('2026-12-01T08:00:00.000Z', { country: 'CA' }),
        seen('2026-12-01T09:00:00.000Z', { country: 'CA' }),
        seen('2026-12-01T10:00:00.000Z', { country: 'US' }),
        seen('2026-12-01T11:00:00.000Z', { country: 'US', ip: '203.0.113.9' }),
        seen('2026-12-01T12:00:00.000Z', { country: null, ip: '203.0.113.10' })
      ]),
      'day',
      { by: (_, row) => row.country ?? undefined }
    );
    assert.deepEqual([...days[0].by].sort(), [
      ['CA', 1],
      ['US', 2]
    ]);
  });

  it('gives nothing where nothing was seen', () => {
    assert.deepEqual(trendOf([], 'day'), []);
  });
});

describe('unmappedOf', () => {
  it('lists the kinds the page could not name, most visitors first, with how it read them', () => {
    const numbered = {
      ids: '1234:abcd',
      name: 'Some Pad',
      named: 'none',
      mapping: '',
      buttons: 12
    };
    const rows = [
      seen('2026-12-01T08:00:00.000Z'),
      seen('2026-12-01T09:00:00.000Z', { ids: '0f0d:00c1', name: 'A Stick', named: 'guess' }),
      seen('2026-12-02T08:00:00.000Z', numbered),
      seen('2026-12-02T09:00:00.000Z', numbered),
      seen('2026-12-03T08:00:00.000Z', { ...numbered, ip: '203.0.113.9', browser: 'Firefox' }),
      // The same pad where its browser named it, which is not counted.
      seen('2026-12-04T08:00:00.000Z', { ...numbered, named: 'sdl', ip: '203.0.113.10' })
    ];
    assert.deepEqual(unmappedOf(visitorsOf(rows), controllersOf(rows).kindOf), [
      {
        kind: '1234:abcd',
        count: 2,
        rows: 3,
        last: '2026-12-03T08:00:00.000Z',
        readings: ['unmapped, 12 buttons and 4 axes'],
        where: [
          ['Chrome on Android', 1],
          ['Firefox on Android', 1]
        ]
      },
      {
        kind: '0f0d:00c1',
        count: 1,
        rows: 1,
        last: '2026-12-01T09:00:00.000Z',
        readings: ['named by a guess'],
        where: [['Chrome on Android', 1]]
      }
    ]);
  });

  it('gives none where the page named every pad', () => {
    const rows = [seen('2026-12-01T08:00:00.000Z')];
    assert.deepEqual(unmappedOf(visitorsOf(rows), controllersOf(rows).kindOf), []);
  });
});

describe('mapsOf', () => {
  const [one, other] = ['{"map":{"south":"button1"}}', '{"map":{"south":"button0"}}'];
  const sense = { ids: '054c:0e46', name: 'PS VR2 Sense', named: 'capture', numbering: 'hid' };

  it("lists each map players' checks made of a kind once, with how many visitors sent it", () => {
    const rows = [
      seen('2026-12-01T08:00:00.000Z'),
      seen('2026-12-01T09:00:00.000Z', { ...sense, map: one }),
      // The same visitor again, and another with the same map in another browser.
      seen('2026-12-02T09:00:00.000Z', { ...sense, map: one }),
      seen('2026-12-03T09:00:00.000Z', { ...sense, map: one, ip: '203.0.113.9', browser: 'Edge' }),
      // A third with another map, and one in a browser whose numbering padbench does not know.
      seen('2026-12-04T09:00:00.000Z', { ...sense, map: other, ip: '203.0.113.10' }),
      seen('2026-12-05T09:00:00.000Z', {
        ...sense,
        map: other,
        numbering: null,
        ip: '203.0.113.11'
      }),
      // Another pad, which fewer visitors sent a map of.
      seen('2026-12-06T09:00:00.000Z', { ids: '3537:1041', name: null, named: 'capture', map: one })
    ];
    assert.deepEqual(
      mapsOf(visitorsOf(rows), controllersOf(rows).kindOf).map(
        ({ kind, map, numbering, count, rows }) => [kind, map, numbering, count, rows]
      ),
      [
        ['054c:0e46', one, 'hid', 2, 3],
        ['054c:0e46', other, null, 1, 1],
        ['054c:0e46', other, 'hid', 1, 1],
        ['3537:1041', one, null, 1, 1]
      ]
    );
    const [first] = mapsOf(visitorsOf(rows), controllersOf(rows).kindOf);
    assert.equal(first.last, '2026-12-03T09:00:00.000Z');
    assert.deepEqual(first.where, [
      ['Chrome on Android', 1],
      ['Edge on Android', 1]
    ]);
  });

  it('gives none where no player sent a map', () => {
    const rows = [seen('2026-12-01T08:00:00.000Z'), seen('2026-12-01T09:00:00.000Z', sense)];
    assert.deepEqual(mapsOf(visitorsOf(rows), controllersOf(rows).kindOf), []);
  });
});
