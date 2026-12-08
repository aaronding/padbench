import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  controllersOf,
  devicesOf,
  networkOf,
  readingOf,
  referrerOf,
  tally,
  type SeenRow
} from './devices.ts';

// What `just seen` makes of the controllers seen: the devices that sent them, and how many devices
// count each thing.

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
