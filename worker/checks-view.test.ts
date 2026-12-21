import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkControllersOf,
  checkDevicesOf,
  checkTally,
  checkVisitorsOf,
  mapsOf,
  parseList,
  type CheckRow
} from './checks-view.ts';

function row(overrides: Partial<CheckRow> = {}): CheckRow {
  return {
    received: '2026-12-21T12:00:00.000Z',
    source: 'gamepad',
    ids: '1234:5678',
    name: 'Generic Pad',
    xinput: 0,
    mapping: '',
    buttons: 12,
    axes: 6,
    named: 'capture',
    kind: 'map',
    done: 12,
    total: 12,
    skipped: '[]',
    absent: '[]',
    map: '{"map":{"south":"button1"}}',
    numbering: 'hid',
    details: 'Controller: Generic Pad',
    ip: '203.0.113.1',
    browser: 'Chrome',
    system: 'Windows',
    country: 'US',
    city: 'Seattle',
    network: 'ISP A',
    ...overrides
  };
}

describe('checkVisitorsOf and checkDevicesOf', () => {
  it('groups IPv4 and IPv6 /64 into visitors and splits devices by browser and system', () => {
    const rows = [
      row({ ip: '2001:db8:0:1::1', browser: 'Chrome' }),
      row({ ip: '2001:db8:0:1::2', browser: 'Firefox' }),
      row({ ip: null, browser: 'Safari' })
    ];
    assert.equal(checkVisitorsOf(rows).length, 2);
    assert.equal(checkDevicesOf(rows).length, 3);
  });
});

describe('mapsOf', () => {
  it('groups player maps by controller, numbering, and map, counting distinct visitors', () => {
    const rows = [
      row({ ip: '192.0.2.1', received: '2026-12-21T10:00:00.000Z' }),
      // Same visitor submitting the same map twice counts as 1 visitor, 2 rows.
      row({ ip: '192.0.2.1', received: '2026-12-21T11:00:00.000Z' }),
      // Second visitor agreeing on the same map.
      row({ ip: '192.0.2.2', browser: 'Edge', received: '2026-12-21T12:00:00.000Z' }),
      // Third visitor with a different map for the same pad.
      row({
        ip: '192.0.2.3',
        map: '{"map":{"south":"button0"}}',
        received: '2026-12-21T13:00:00.000Z'
      }),
      // Regular check with no map is excluded from mapsOf.
      row({
        ip: '192.0.2.4',
        ids: '054c:0ce6',
        name: 'DualSense',
        kind: 'check',
        named: 'source',
        map: null,
        numbering: null
      })
    ];
    const groups = checkVisitorsOf(rows);
    const { kindOf } = checkControllersOf(rows);
    const maps = mapsOf(groups, kindOf);
    assert.deepEqual(maps, [
      {
        kind: '1234:5678',
        numbering: 'hid',
        map: '{"map":{"south":"button1"}}',
        count: 2,
        unattributed: 0,
        rows: 3,
        last: '2026-12-21T12:00:00.000Z',
        where: [
          ['Chrome on Windows', 2],
          ['Edge on Windows', 1]
        ]
      },
      {
        kind: '1234:5678',
        numbering: 'hid',
        map: '{"map":{"south":"button0"}}',
        count: 1,
        unattributed: 0,
        rows: 1,
        last: '2026-12-21T13:00:00.000Z',
        where: [['Chrome on Windows', 1]]
      }
    ]);
  });

  it('keeps maps without addresses without counting them as distinct visitors', () => {
    const rows = [row({ ip: null }), row({ ip: null }), row()];
    const { kindOf } = checkControllersOf(rows);
    const [map] = mapsOf(checkVisitorsOf(rows), kindOf);
    assert.equal(map.count, 1);
    assert.equal(map.unattributed, 2);
    assert.equal(map.rows, 3);
    assert.deepEqual(map.where, [['Chrome on Windows', 3]]);
  });
});

describe('checkControllersOf, checkTally, and parseList', () => {
  it('labels keyboards and tallies by kind', () => {
    const rows = [
      row({ source: 'keyboard', ids: null, name: null, kind: 'check', map: null, numbering: null }),
      row({ ids: '054c:0ce6', name: 'DualSense', kind: 'check', map: null, numbering: null })
    ];
    const controllers = checkControllersOf(rows);
    assert.equal(controllers.kindOf(rows[0]), 'keyboard');
    assert.equal(controllers.labelOf('keyboard'), 'Keyboard');
    const groups = checkVisitorsOf(rows);
    assert.deepEqual(
      checkTally(groups, (g) => g.rows.map((r) => r.kind)),
      [['check', 1]]
    );
    assert.deepEqual(parseList('["south","guide"]'), ['south', 'guide']);
    assert.deepEqual(parseList('not json'), []);
  });
});
