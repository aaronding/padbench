import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { handleCheck, LIMITS, PURGE, purgeBefore, type Check, type Services } from './checks.ts';
import type { Cf } from './seen.ts';

const ADDRESS = 'https://padbench.com/api/checks';
const NOW = new Date('2026-12-21T12:00:00.000Z');

const DUALSENSE_CHECK = {
  source: 'gamepad',
  ids: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  xinput: false,
  mapping: 'standard',
  buttons: 17,
  axes: 4,
  named: 'source',
  kind: 'check',
  done: 18,
  total: 19,
  skipped: ['guide'],
  absent: [],
  details: 'Controller: DualSense\nCheck of every control: 18 of 19 done'
};

const MAPPED_CHECK = {
  source: 'gamepad',
  ids: '1234:5678',
  name: 'Generic Pad',
  xinput: false,
  mapping: '',
  buttons: 12,
  axes: 6,
  named: 'capture',
  kind: 'map',
  done: 16,
  total: 18,
  skipped: ['guide'],
  absent: ['misc1'],
  map: { map: { east: 'button2', south: 'button1' }, repeats: ['button7', 'button6'] },
  numbering: 'hid',
  details: 'Controller: Generic Pad\nMap from the check: {"south":"button1"}'
};

const UNKNOWN_SENDER = {
  ip: null,
  browser: null,
  system: null,
  country: null,
  city: null,
  network: null
};

const CHROME_ON_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

function fake(allowed = Infinity, cf?: Cf) {
  const kept: Check[] = [];
  const asked: string[] = [];
  const services: Services = {
    allow: async (address) => {
      asked.push(address);
      return asked.length <= allowed;
    },
    keep: async (check) => {
      kept.push(check);
    },
    now: () => NOW,
    cf: () => cf
  };
  return { services, kept, asked };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(ADDRESS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
}

describe('POST /api/checks', () => {
  it('keeps a standard check result with details and sender metadata', async () => {
    const { services, kept } = fake(Infinity, {
      country: 'US',
      city: 'Seattle',
      asOrganization: 'Example Net'
    });
    const response = await handleCheck(
      post(DUALSENSE_CHECK, {
        origin: 'https://padbench.com',
        'cf-connecting-ip': '203.0.113.7',
        'user-agent': CHROME_ON_WINDOWS
      }),
      services
    );
    assert.equal(response.status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-12-21T12:00:00.000Z',
        source: 'gamepad',
        ids: '054c:0ce6',
        name: 'DualSense Wireless Controller',
        xinput: false,
        mapping: 'standard',
        buttons: 17,
        axes: 4,
        named: 'source',
        kind: 'check',
        done: 18,
        total: 19,
        skipped: '["guide"]',
        absent: '[]',
        map: null,
        numbering: null,
        details: DUALSENSE_CHECK.details,
        ip: '203.0.113.7',
        browser: 'Chrome',
        system: 'Windows',
        country: 'US',
        city: 'Seattle',
        network: 'Example Net'
      }
    ]);
  });

  it('keeps a mapping check and canonicalizes its map keys and repeats', async () => {
    const { services, kept } = fake();
    const response = await handleCheck(post(MAPPED_CHECK), services);
    assert.equal(response.status, 204);
    assert.equal(kept.length, 1);
    assert.equal(
      kept[0].map,
      '{"map":{"east":"button2","south":"button1"},"repeats":["button6","button7"]}'
    );
    assert.equal(kept[0].numbering, 'hid');
    assert.equal(kept[0].skipped, '["guide"]');
    assert.equal(kept[0].absent, '["misc1"]');
  });

  it('keeps a guided capture map with null numbering and null details', async () => {
    const { services, kept } = fake();
    const response = await handleCheck(
      post({
        ...MAPPED_CHECK,
        kind: 'capture',
        done: 0,
        total: 0,
        skipped: [],
        absent: [],
        map: { map: { south: 'button0' } },
        numbering: null,
        details: null
      }),
      services
    );
    assert.equal(response.status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-12-21T12:00:00.000Z',
        source: 'gamepad',
        ids: '1234:5678',
        name: 'Generic Pad',
        xinput: false,
        mapping: '',
        buttons: 12,
        axes: 6,
        named: 'capture',
        kind: 'capture',
        done: 0,
        total: 0,
        skipped: '[]',
        absent: '[]',
        map: '{"map":{"south":"button0"}}',
        numbering: null,
        details: null,
        ...UNKNOWN_SENDER
      }
    ]);
  });

  it('allows a stopped mapping check with no map produced yet', async () => {
    const { services, kept } = fake();
    const stopped: Record<string, unknown> = { ...MAPPED_CHECK, done: 0, named: 'none' };
    delete stopped.map;
    delete stopped.numbering;
    const response = await handleCheck(post(stopped), services);
    assert.equal(response.status, 204);
    assert.equal(kept[0].map, null);
    assert.equal(kept[0].numbering, null);
  });

  it('strips terminal control characters from name and details while keeping newlines', async () => {
    const { services, kept } = fake();
    const response = await handleCheck(
      post({
        ...DUALSENSE_CHECK,
        name: '\u001b[2JPad\u0007',
        details: 'Line 1\n\tLine 2\u001b[31m\u202e'
      }),
      services
    );
    assert.equal(response.status, 204);
    assert.equal(kept[0].name, '[2JPad');
    assert.equal(kept[0].details, 'Line 1\n\tLine 2[31m');
  });

  it('refuses invalid payloads, origins, methods, content types, and rate-limited requests', async () => {
    const { services, kept } = fake();
    for (const body of [
      'not json',
      {},
      { ...DUALSENSE_CHECK, source: 'engine' },
      { ...DUALSENSE_CHECK, kind: 'other' },
      { ...DUALSENSE_CHECK, done: 20, total: 19 },
      { ...DUALSENSE_CHECK, done: -1 },
      { ...DUALSENSE_CHECK, skipped: ['bad key!'] },
      { ...DUALSENSE_CHECK, absent: [42] },
      { ...DUALSENSE_CHECK, details: 'x'.repeat(LIMITS.details + 1) },
      // Regular check cannot carry a map.
      { ...DUALSENSE_CHECK, map: { map: { south: 'button0' } }, numbering: 'hid' },
      // Capture must carry a map.
      { ...DUALSENSE_CHECK, kind: 'capture', done: 0, total: 0 },
      // Map must come with numbering.
      { ...MAPPED_CHECK, numbering: undefined },
      { ...MAPPED_CHECK, map: undefined },
      // Bad map shapes.
      { ...MAPPED_CHECK, map: { map: {} } },
      { ...MAPPED_CHECK, map: { map: { south: 'notabutton' } } },
      { ...MAPPED_CHECK, map: { map: { south: 'button0' }, extra: 1 } },
      { ...MAPPED_CHECK, map: { map: { south: 'button0' }, repeats: ['bad'] } },
      { ...MAPPED_CHECK, numbering: 'chrome' }
    ]) {
      const response = await handleCheck(post(body), services);
      assert.equal(response.status, 400, JSON.stringify(body));
    }

    assert.equal(
      (await handleCheck(post(DUALSENSE_CHECK, { origin: 'https://example.com' }), services))
        .status,
      403
    );
    assert.equal(
      (await handleCheck(post(DUALSENSE_CHECK, { origin: 'http://tauri.localhost' }), services))
        .status,
      403
    );
    assert.equal((await handleCheck(new Request(ADDRESS), services)).status, 405);
    assert.equal(
      (
        await handleCheck(
          new Request(ADDRESS, {
            method: 'POST',
            headers: { 'content-type': 'text/plain' },
            body: JSON.stringify(DUALSENSE_CHECK)
          }),
          services
        )
      ).status,
      415
    );
    assert.equal(
      (
        await handleCheck(
          post(JSON.stringify({ ...DUALSENSE_CHECK, pad: 'x'.repeat(LIMITS.body) })),
          services
        )
      ).status,
      413
    );
    assert.deepEqual(kept, []);

    const limited = fake(1);
    assert.equal((await handleCheck(post(DUALSENSE_CHECK), limited.services)).status, 204);
    assert.equal((await handleCheck(post(DUALSENSE_CHECK), limited.services)).status, 429);
  });
});

describe('checks purge', () => {
  it('deletes old checks without a map and strips sender info from old checks with a map', () => {
    const db = new DatabaseSync(':memory:');
    const migrations = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(migrations).sort())
      db.exec(readFileSync(new URL(file, migrations), 'utf8'));

    const insert = db.prepare(
      'INSERT INTO checks (received, source, ids, name, xinput, mapping, buttons, axes, named,' +
        ' kind, done, total, skipped, absent, map, numbering, details,' +
        ' ip, browser, system, country, city, network)' +
        " VALUES (?, 'gamepad', ?, ?, 0, '', 12, 6, ?, ?, 10, 12, '[]', '[]', ?, ?, 'details'," +
        " '203.0.113.7', 'Chrome', 'Windows', 'US', 'Seattle', 'Example Net')"
    );
    const old = '2026-09-22T11:59:59.999Z';
    const recent = '2026-09-22T12:00:00.000Z';
    insert.run(old, '054c:0ce6', 'DualSense', 'source', 'check', null, null);
    insert.run(
      old,
      '1234:5678',
      'Generic Pad',
      'capture',
      'map',
      '{"map":{"south":"button1"}}',
      'hid'
    );
    insert.run(recent, '054c:0ce6', 'DualSense', 'source', 'check', null, null);

    const runPurge = () => {
      for (const statement of PURGE) db.prepare(statement).run(purgeBefore(NOW));
      return db
        .prepare(
          'SELECT received, ids, kind, map, ip, browser, system, country, city, network FROM checks ORDER BY id'
        )
        .all()
        .map((row) => ({ ...row }));
    };

    const expected = [
      {
        received: old,
        ids: '1234:5678',
        kind: 'map',
        map: '{"map":{"south":"button1"}}',
        ip: null,
        browser: 'Chrome',
        system: 'Windows',
        country: null,
        city: null,
        network: null
      },
      {
        received: recent,
        ids: '054c:0ce6',
        kind: 'check',
        map: null,
        ip: '203.0.113.7',
        browser: 'Chrome',
        system: 'Windows',
        country: 'US',
        city: 'Seattle',
        network: 'Example Net'
      }
    ];
    assert.deepEqual(runPurge(), expected);
    assert.deepEqual(runPurge(), expected);
  });
});
