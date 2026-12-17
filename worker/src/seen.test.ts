import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import {
  handleSeen,
  LIMITS,
  PURGE,
  purgeBefore,
  senderOf,
  whereFrom,
  type Cf,
  type Seen,
  type Services
} from './seen.ts';

// The endpoint the website tells of each kind of controller it sees (docs/plan.md, Privacy), on
// plain Requests, with the platform's services faked: what it keeps, with who sent it, what it
// refuses, and the order it checks in.

const ADDRESS = 'https://padbench.com/api/seen';
const NOW = new Date('2026-11-16T12:00:00.000Z');

const DUALSENSE = {
  source: 'webhid',
  ids: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  xinput: false,
  mapping: null,
  buttons: 17,
  axes: 6,
  named: 'source'
};

/** How the page read a pad, as a page from before it said so leaves it. */
const UNREAD = { mapping: null, buttons: null, axes: null, named: null };

/** What is kept of a row that sends no map, as every row does but those of a player's check. */
const NO_MAP = { map: null, numbering: null };

/** What is kept of a sender whose request carries no address and no user agent, of whom
 * Cloudflare tells nothing, and whose page does not say what site led to it. */
const UNKNOWN = {
  referrer: null,
  ip: null,
  browser: null,
  system: null,
  country: null,
  city: null,
  network: null
};

/** Chrome on Windows, as it names itself. */
const CHROME_ON_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

/** Services that keep what arrives in `kept`, allow an address `allowed` times, and tell of every
 * request what `cf` says. */
function fake(allowed = Infinity, cf?: Cf) {
  const kept: Seen[] = [];
  const asked: string[] = [];
  const services: Services = {
    allow: async (address) => {
      asked.push(address);
      return asked.length <= allowed;
    },
    keep: async (seen) => {
      kept.push(seen);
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

describe('POST /api/seen', () => {
  it('keeps the kind of controller seen, with when it arrived', async () => {
    const { services, kept } = fake();
    const response = await handleSeen(post(DUALSENSE), services);
    assert.equal(response.status, 204);
    assert.deepEqual(kept, [
      { received: '2026-11-16T12:00:00.000Z', ...DUALSENSE, ...NO_MAP, ...UNKNOWN }
    ]);
  });

  it('keeps the sender’s address, and the browser and system its user agent names', async () => {
    const { services, kept } = fake();
    const headers = { 'cf-connecting-ip': '203.0.113.7', 'user-agent': CHROME_ON_WINDOWS };
    assert.equal((await handleSeen(post(DUALSENSE, headers), services)).status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-11-16T12:00:00.000Z',
        ...DUALSENSE,
        ...NO_MAP,
        ...UNKNOWN,
        ip: '203.0.113.7',
        browser: 'Chrome',
        system: 'Windows'
      }
    ]);
  });

  it('keeps where Cloudflare places the sender, and whose network it is, and nothing else', async () => {
    // As Cloudflare gives it, among much else.
    const cf = {
      country: 'CA',
      city: 'Toronto',
      asOrganization: 'Rogers Communications',
      region: 'Ontario',
      colo: 'YYZ',
      asn: 812
    };
    const { services, kept } = fake(Infinity, cf);
    assert.equal((await handleSeen(post(DUALSENSE), services)).status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-11-16T12:00:00.000Z',
        ...DUALSENSE,
        ...NO_MAP,
        ...UNKNOWN,
        country: 'CA',
        city: 'Toronto',
        network: 'Rogers Communications'
      }
    ]);
  });

  it('keeps no place and no network where Cloudflare gives none', async () => {
    const { services, kept } = fake();
    assert.equal((await handleSeen(post(DUALSENSE), services)).status, 204);
    assert.deepEqual(
      kept.map(({ country, city, network }) => ({ country, city, network })),
      [{ country: null, city: null, network: null }]
    );
  });

  it('keeps an IPv6 address, and none that is not an address', async () => {
    const { services, kept } = fake();
    for (const address of ['2001:db8::1', 'not an address', '203.0.113.7, 198.51.100.1']) {
      await handleSeen(post(DUALSENSE, { 'cf-connecting-ip': address }), services);
    }
    assert.deepEqual(
      kept.map((seen) => seen.ip),
      ['2001:db8::1', null, null]
    );
  });

  it('keeps a pad with no ids and no name, as Chrome reads an Xbox pad on Windows', async () => {
    const { services, kept } = fake();
    const xinput = {
      source: 'gamepad',
      ids: null,
      name: null,
      xinput: true,
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      named: 'source'
    };
    assert.equal((await handleSeen(post(xinput), services)).status, 204);
    assert.deepEqual(kept, [
      { received: '2026-11-16T12:00:00.000Z', ...xinput, ...NO_MAP, ...UNKNOWN }
    ]);
  });

  it('keeps how the page read a pad it could only number, or that a map named', async () => {
    const { services, kept } = fake();
    const wheel = { source: 'gamepad', ids: '346e:0002', name: 'MOZA R9 Base', xinput: false };
    await handleSeen(
      post({ ...wheel, mapping: '', buttons: 20, axes: 6, named: 'none' }),
      services
    );
    await handleSeen(post({ ...DUALSENSE, named: 'record' }), services);
    assert.deepEqual(
      kept.map(({ mapping, buttons, axes, named }) => [mapping, buttons, axes, named]),
      [
        ['', 20, 6, 'none'],
        [null, 17, 6, 'record']
      ]
    );
  });

  it('keeps the map a player\u2019s check made, in order, with whose numbering it is', async () => {
    const { services, kept } = fake();
    const sense = { source: 'gamepad', ids: '054c:0e46', name: 'PS VR2 Sense', xinput: false };
    const read = { ...sense, mapping: '', buttons: 20, axes: 6, named: 'capture' };
    const map = {
      map: { south: 'button1', east: 'button2', righty: 'axis1~' },
      repeats: ['button7']
    };
    assert.equal(
      (await handleSeen(post({ ...read, map, numbering: 'hid' }), services)).status,
      204
    );
    // Firefox's on the Mac, and a browser's own numbering, which padbench does not know.
    const plain = { map: { right_trigger: 'axis2+' } };
    await handleSeen(post({ ...read, map: plain, numbering: 'firefox-mac' }), services);
    await handleSeen(post({ ...read, map: plain, numbering: null }), services);
    assert.deepEqual(
      kept.map(({ named, map, numbering }) => [named, map, numbering]),
      [
        [
          'capture',
          '{"map":{"east":"button2","righty":"axis1~","south":"button1"},"repeats":["button7"]}',
          'hid'
        ],
        ['capture', '{"map":{"right_trigger":"axis2+"}}', 'firefox-mac'],
        ['capture', '{"map":{"right_trigger":"axis2+"}}', null]
      ]
    );
  });

  it('refuses a map that is not one the page makes, or comes without a capture', async () => {
    const { services, kept } = fake();
    const read = { ...DUALSENSE, mapping: '', named: 'capture', numbering: 'hid' };
    const many = Object.fromEntries(
      Array.from({ length: LIMITS.entries + 1 }, (_, i) => [`misc${i}`, `button${i}`])
    );
    for (const body of [
      // A map comes only with what a capture named, and with its numbering.
      { ...read, named: 'none', map: { map: { south: 'button1' } } },
      { ...read, map: { map: { south: 'button1' } }, numbering: undefined },
      { ...read, map: undefined },
      { ...read, map: null },
      { ...read, map: { map: { south: 'button1' } }, numbering: 'chrome' },
      // Only what a map holds, as the page writes it.
      { ...read, map: 'south:button1' },
      { ...read, map: { map: {} } },
      { ...read, map: { map: { south: 'button1' }, note: 'hi' } },
      { ...read, map: { map: { South: 'button1' } } },
      { ...read, map: { map: { south: 'B1' } } },
      { ...read, map: { map: { south: 'button01' } } },
      { ...read, map: { map: { south: 'button1~' } } },
      { ...read, map: { map: { south: 1 } } },
      { ...read, map: { map: many } },
      { ...read, map: { map: { south: 'button1' }, repeats: 'button7' } },
      { ...read, map: { map: { south: 'button1' }, repeats: ['axis2+'] } },
      // Nor from a page from before it said how it read a pad.
      { source: 'gamepad', ids: null, name: null, xinput: false, map: { map: { a: 'button0' } } }
    ]) {
      const response = await handleSeen(post(body), services);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.deepEqual(kept, []);
  });

  it('keeps a device the page set aside as no controller, marked a headset', async () => {
    const { services, kept } = fake();
    const headset = {
      source: 'gamepad',
      ids: '03f0:05b7',
      name: 'HyperX Cloud III Wireless',
      xinput: false
    };
    const response = await handleSeen(
      post({ ...headset, mapping: '', buttons: 7, axes: 0, named: 'headset' }),
      services
    );
    assert.equal(response.status, 204);
    assert.deepEqual(
      kept.map(({ name, mapping, buttons, axes, named }) => [name, mapping, buttons, axes, named]),
      [['HyperX Cloud III Wireless', '', 7, 0, 'headset']]
    );
  });

  it('keeps the site that led to padbench, by its host, or that there was none', async () => {
    const { services, kept } = fake();
    for (const referrer of ['cn.bing.com', 'com.google.android.gm', null, undefined])
      assert.equal((await handleSeen(post({ ...DUALSENSE, referrer }), services)).status, 204);
    assert.deepEqual(
      kept.map((seen) => seen.referrer),
      // None, as the page says it, is kept empty; a page from before it was sent leaves it unknown.
      ['cn.bing.com', 'com.google.android.gm', '', null]
    );
  });

  it('refuses a site that is more than a host', async () => {
    const { services, kept } = fake();
    for (const referrer of [
      '',
      42,
      'https://cn.bing.com/search?q=gamepad',
      'bing.com/search',
      'Bing.com',
      'a b',
      'x'.repeat(254)
    ]) {
      const response = await handleSeen(post({ ...DUALSENSE, referrer }), services);
      assert.equal(response.status, 400, JSON.stringify(referrer));
    }
    assert.deepEqual(kept, []);
  });

  it('keeps what a page from before it said how it read a pad sends, with that unknown', async () => {
    const { services, kept } = fake();
    const { source, ids, name, xinput } = DUALSENSE;
    assert.equal((await handleSeen(post({ source, ids, name, xinput }), services)).status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-11-16T12:00:00.000Z',
        source,
        ids,
        name,
        xinput,
        ...UNREAD,
        ...NO_MAP,
        ...UNKNOWN
      }
    ]);
  });

  it('keeps nothing else the page sends, nor a browser it claims', async () => {
    const { services, kept } = fake();
    await handleSeen(post({ ...DUALSENSE, browser: 'Chrome', serial: 'ABC123' }), services);
    assert.deepEqual(kept, [
      { received: '2026-11-16T12:00:00.000Z', ...DUALSENSE, ...NO_MAP, ...UNKNOWN }
    ]);
  });

  it('keeps a name without what a terminal would act on', async () => {
    const { services, kept } = fake();
    await handleSeen(post({ ...DUALSENSE, name: '\u001b[2JPad\u202e\u0007 ' }), services);
    await handleSeen(post({ ...DUALSENSE, name: '\u001b\u0007' }), services);
    // The escape gone, what followed it is plain text.
    assert.deepEqual(
      kept.map((seen) => seen.name),
      ['[2JPad', null]
    );
  });

  it('refuses what the page never sends', async () => {
    const { services, kept } = fake();
    for (const body of [
      'not json',
      '[]',
      'null',
      {},
      { ...DUALSENSE, source: 'engine' },
      { ...DUALSENSE, source: 'keyboard' },
      { ...DUALSENSE, ids: '54c:ce6' },
      { ...DUALSENSE, ids: '054C:0CE6' },
      { ...DUALSENSE, ids: 1356 },
      { ...DUALSENSE, ids: undefined },
      { ...DUALSENSE, name: 42 },
      { ...DUALSENSE, name: 'x'.repeat(LIMITS.name + 1) },
      { ...DUALSENSE, xinput: 'no' },
      { ...DUALSENSE, xinput: undefined },
      { ...DUALSENSE, mapping: 42 },
      { ...DUALSENSE, mapping: 'x'.repeat(LIMITS.mapping + 1) },
      { ...DUALSENSE, buttons: null },
      { ...DUALSENSE, buttons: -1 },
      { ...DUALSENSE, buttons: 1.5 },
      { ...DUALSENSE, buttons: LIMITS.controls + 1 },
      { ...DUALSENSE, axes: '6' },
      { ...DUALSENSE, named: null },
      { ...DUALSENSE, named: 'browser' },
      // How the page read it comes whole or not at all.
      { ...DUALSENSE, named: undefined },
      { ...DUALSENSE, mapping: undefined, buttons: undefined, axes: undefined }
    ]) {
      const response = await handleSeen(post(body), services);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.deepEqual(kept, []);
  });

  it('refuses a body too long to be the page’s', async () => {
    const { services, kept } = fake();
    const long = JSON.stringify({ ...DUALSENSE, padding: 'x'.repeat(LIMITS.body) });
    assert.equal((await handleSeen(post(long), services)).status, 413);
    assert.deepEqual(kept, []);
  });

  it('limits each address before reading what it sent', async () => {
    const { services, kept, asked } = fake(1);
    const headers = { 'cf-connecting-ip': '203.0.113.7' };
    assert.equal((await handleSeen(post(DUALSENSE, headers), services)).status, 204);
    assert.equal((await handleSeen(post('not json', headers), services)).status, 429);
    assert.deepEqual(asked, ['203.0.113.7', '203.0.113.7']);
    assert.equal(kept.length, 1);
  });

  it('answers 500 when it cannot be kept, and logs only the error', async () => {
    const { services } = fake();
    const logged: unknown[][] = [];
    const error = console.error;
    console.error = (...args: unknown[]) => logged.push(args);
    try {
      const response = await handleSeen(post(DUALSENSE), {
        ...services,
        keep: async () => {
          throw new Error('D1 is down');
        }
      });
      assert.equal(response.status, 500);
    } finally {
      console.error = error;
    }
    assert.deepEqual(logged, [['A controller seen could not be kept:', 'D1 is down']]);
  });

  it('takes only JSON, and only POST', async () => {
    const { services, kept } = fake();
    const text = new Request(ADDRESS, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify(DUALSENSE)
    });
    assert.equal((await handleSeen(text, services)).status, 415);
    const get = await handleSeen(new Request(ADDRESS), services);
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
    assert.deepEqual(kept, []);
  });
});

describe('who may send it', () => {
  it('lets padbench.com send it, as its own origin', async () => {
    const { services, kept } = fake();
    const response = await handleSeen(
      post(DUALSENSE, { origin: 'https://padbench.com' }),
      services
    );
    assert.equal(response.status, 204);
    assert.equal(kept.length, 1);
  });

  it('refuses the app’s pages, which never send it, and any other site’s', async () => {
    const { services, kept, asked } = fake();
    for (const origin of ['http://tauri.localhost', 'https://example.com']) {
      const response = await handleSeen(post(DUALSENSE, { origin }), services);
      assert.equal(response.status, 403, origin);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
    }
    assert.deepEqual(asked, []);
    assert.deepEqual(kept, []);
  });
});

describe('the browser and the system', () => {
  it('are named as each user agent gives them', () => {
    const agents: [string, string | null, string | null][] = [
      [CHROME_ON_WINDOWS, 'Chrome', 'Windows'],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0',
        'Edge',
        'Windows'
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 OPR/126.0.0.0',
        'Opera',
        'Windows'
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0',
        'Firefox',
        'macOS'
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
        'Safari',
        'macOS'
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
        'Safari',
        'iPhone'
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.7444.77 Mobile/15E148 Safari/604.1',
        'Chrome',
        'iPhone'
      ],
      [
        'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
        'Safari',
        'iPad'
      ],
      [
        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
        'Chrome',
        'Android'
      ],
      [
        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
        'Samsung Internet',
        'Android'
      ],
      [
        'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
        'Chrome',
        'ChromeOS'
      ],
      [
        'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
        'Firefox',
        'Linux'
      ],
      ['curl/8.11.1', null, null],
      ['', null, null]
    ];
    for (const [agent, browser, system] of agents) {
      assert.deepEqual(whereFrom(agent), { browser, system }, agent);
    }
  });
});

describe('the country, the city and the network', () => {
  it('are kept as Cloudflare gives them, and only those that read as such', () => {
    const senders: [Cf | undefined, string | null, string | null][] = [
      [{ country: 'DE', city: 'Frankfurt am Main' }, 'DE', 'Frankfurt am Main'],
      [{ country: 'JP', city: '  Ōsaka ' }, 'JP', 'Ōsaka'],
      // Cloudflare's own, for an address it cannot place and for Tor.
      [{ country: 'XX' }, 'XX', null],
      [{ country: 'T1' }, 'T1', null],
      [{ country: 'ca', city: '' }, null, null],
      [{ country: 'CAN', city: 'x'.repeat(101) }, null, null],
      [{ country: 42, city: ['Toronto'] }, null, null],
      [{}, null, null],
      [undefined, null, null]
    ];
    for (const [cf, country, city] of senders) {
      assert.deepEqual(senderOf(cf), { country, city, network: null }, JSON.stringify(cf));
    }
  });

  it('names the network as Cloudflare does, a relay’s included', () => {
    const networks: [unknown, string | null][] = [
      ['Mozilla Corporation', 'Mozilla Corporation'],
      ['Cloudflare, Inc.', 'Cloudflare, Inc.'],
      [' China Mobile communications corporation ', 'China Mobile communications corporation'],
      ['', null],
      ['x'.repeat(101), null],
      [13335, null],
      [undefined, null]
    ];
    for (const [asOrganization, network] of networks) {
      assert.equal(senderOf({ asOrganization }).network, network, JSON.stringify(asOrganization));
    }
  });
});

describe('the purge', () => {
  it('purges what arrived more than 90 days before it runs', () => {
    assert.equal(purgeBefore(NOW), '2026-08-18T12:00:00.000Z');
  });

  it('deletes the old rows, a headset among them, but keeps a pad the page could only number, and a player\u2019s map, without their senders', () => {
    // The table as the migrations make it, in SQLite, which D1 is.
    const db = new DatabaseSync(':memory:');
    const migrations = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(migrations).sort())
      db.exec(readFileSync(new URL(file, migrations), 'utf8'));
    const insert = db.prepare(
      'INSERT INTO seen (received, source, ids, name, xinput, mapping, buttons, axes, named,' +
        ' referrer, ip, browser, system, country, city, network)' +
        " VALUES (?, 'gamepad', ?, ?, 0, '', ?, ?, ?," +
        " 'cn.bing.com', '203.0.113.7', 'Edge', 'Windows', 'CN', 'Shanghai', 'China Mobile')"
    );
    const [old, recent] = ['2026-08-18T11:59:59.999Z', '2026-08-18T12:00:00.000Z'];
    insert.run(old, '054c:0ce6', 'DualSense Wireless Controller', 20, 6, 'source');
    insert.run(old, '0079:181c', 'Gamepad', 20, 6, 'guess');
    // From a page from before it said what named a pad's controls.
    insert.run(old, '057e:2009', null, 20, 6, null);
    insert.run(old, '346e:0002', 'MOZA R9 Base', 20, 6, 'none');
    // A headset, which the page of the time took for a pad it could only number.
    insert.run(old, '03f0:05b7', 'HyperX Cloud III Wireless', 7, 0, 'none');
    // And one the page marked as it does now.
    insert.run(old, '1b1c:2a09', 'CORSAIR VOID WIRELESS v2 Gaming Headset', 7, 0, 'headset');
    insert.run(recent, '054c:0ce6', 'DualSense Wireless Controller', 20, 6, 'source');
    insert.run(recent, '03f0:05b7', 'HyperX Cloud III Wireless', 7, 0, 'none');
    // The map a player's check made, which says how to name a pad, kept as one the page could only
    // number is.
    const map = '{"map":{"south":"button1"}}';
    db.prepare(
      'INSERT INTO seen (received, source, ids, name, xinput, mapping, buttons, axes, named, map,' +
        ' numbering, referrer, ip, browser, system, country, city, network)' +
        " VALUES (?, 'gamepad', '054c:0e46', 'PS VR2 Sense', 0, '', 20, 6, 'capture', ?, 'hid'," +
        " 'cn.bing.com', '203.0.113.7', 'Edge', 'Windows', 'CN', 'Shanghai', 'China Mobile')"
    ).run(old, map);

    const purge = () => {
      for (const statement of PURGE) db.prepare(statement).run(purgeBefore(NOW));
      return db
        .prepare(
          'SELECT received, ids, name, mapping, buttons, axes, named, map, browser, system,' +
            ' referrer, ip, country, city, network FROM seen ORDER BY id'
        )
        .all()
        .map((row) => ({ ...row }));
    };
    const sender = {
      referrer: 'cn.bing.com',
      ip: '203.0.113.7',
      country: 'CN',
      city: 'Shanghai',
      network: 'China Mobile'
    };
    const nobody = { referrer: null, ip: null, country: null, city: null, network: null };
    const read = { mapping: '', buttons: 20, axes: 6, browser: 'Edge', system: 'Windows' };
    const kept = [
      {
        received: old,
        ids: '346e:0002',
        name: 'MOZA R9 Base',
        named: 'none',
        map: null,
        ...read,
        ...nobody
      },
      {
        received: recent,
        ids: '054c:0ce6',
        name: 'DualSense Wireless Controller',
        named: 'source',
        map: null,
        ...read,
        ...sender
      },
      {
        received: recent,
        ids: '03f0:05b7',
        name: 'HyperX Cloud III Wireless',
        named: 'none',
        map: null,
        ...read,
        buttons: 7,
        axes: 0,
        ...sender
      },
      {
        received: old,
        ids: '054c:0e46',
        name: 'PS VR2 Sense',
        named: 'capture',
        map,
        ...read,
        ...nobody
      }
    ];
    assert.deepEqual(purge(), kept);
    // A second run finds nothing more to do.
    assert.deepEqual(purge(), kept);
  });
});
