import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleSeen, LIMITS, purgeBefore, type Seen, type Services } from './seen.ts';

// The endpoint the website tells of each kind of controller it sees (docs/plan.md, Privacy), on
// plain Requests, with the platform's services faked: what it keeps, what it refuses, and the
// order it checks in.

const ADDRESS = 'https://padbench.com/api/seen';
const NOW = new Date('2026-11-16T12:00:00.000Z');

const DUALSENSE = {
  source: 'webhid',
  ids: '054c:0ce6',
  name: 'DualSense Wireless Controller',
  xinput: false
};

/** Services that keep what arrives in `kept`, and allow an address `allowed` times. */
function fake(allowed = Infinity) {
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
    now: () => NOW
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
    assert.deepEqual(kept, [{ received: '2026-11-16T12:00:00.000Z', ...DUALSENSE }]);
  });

  it('keeps a pad with no ids and no name, as Chrome reads an Xbox pad on Windows', async () => {
    const { services, kept } = fake();
    const xinput = { source: 'gamepad', ids: null, name: null, xinput: true };
    assert.equal((await handleSeen(post(xinput), services)).status, 204);
    assert.deepEqual(kept, [{ received: '2026-11-16T12:00:00.000Z', ...xinput }]);
  });

  it('keeps nothing it does not know', async () => {
    const { services, kept } = fake();
    await handleSeen(post({ ...DUALSENSE, browser: 'Chrome', serial: 'ABC123' }), services);
    assert.deepEqual(kept, [{ received: '2026-11-16T12:00:00.000Z', ...DUALSENSE }]);
  });

  it('keeps a name without what a terminal would act on', async () => {
    const { services, kept } = fake();
    await handleSeen(post({ ...DUALSENSE, name: '\u001b[2JPad‮\u0007 ' }), services);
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
      { ...DUALSENSE, xinput: undefined }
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

describe('the purge', () => {
  it('deletes what arrived more than 90 days before it runs', () => {
    assert.equal(purgeBefore(NOW), '2026-08-18T12:00:00.000Z');
  });
});
