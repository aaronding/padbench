import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleFeedback, LIMITS, purgeBefore, type Message, type Services } from './feedback.ts';

// The feedback endpoint (docs/plan.md, Feedback), on plain Requests, with the platform's services
// faked: what it keeps, what it refuses, and the order it checks in.

const ADDRESS = 'https://padbench.com/api/feedback';
const NOW = new Date('2026-10-08T12:00:00.000Z');

/** Services that keep what arrives in `kept`, and allow an address `allowed` times. */
function fake(allowed = Infinity) {
  const kept: Message[] = [];
  const asked: string[] = [];
  const services: Services = {
    allow: async (address) => {
      asked.push(address);
      return asked.length <= allowed;
    },
    keep: async (message) => {
      kept.push(message);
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

describe('POST /api/feedback', () => {
  it('keeps what was sent, with when it arrived', async () => {
    const { services, kept } = fake();
    const response = await handleFeedback(
      post({
        about: ['bug', 'idea'],
        message: 'The left stick drifts.',
        details: 'PadBench 0.1.0'
      }),
      services
    );
    assert.equal(response.status, 204);
    assert.deepEqual(kept, [
      {
        received: '2026-10-08T12:00:00.000Z',
        about: ['bug', 'idea'],
        message: 'The left stick drifts.',
        details: 'PadBench 0.1.0'
      }
    ]);
  });

  it('keeps a message without the test details, or without saying what it is about', async () => {
    const { services, kept } = fake();
    const response = await handleFeedback(post({ message: 'Thanks!' }), services);
    assert.equal(response.status, 204);
    assert.deepEqual(kept, [
      { received: '2026-10-08T12:00:00.000Z', about: [], message: 'Thanks!', details: null }
    ]);
  });

  it('refuses what the dialog never sends', async () => {
    const { services, kept } = fake();
    for (const body of [
      'not json',
      '[]',
      'null',
      {},
      { message: '   ' },
      { message: 42 },
      { message: 'x'.repeat(LIMITS.message + 1) },
      { message: 'Hi', about: 'bug' },
      { message: 'Hi', about: ['bug', 'bug'] },
      { message: 'Hi', about: ['praise'] },
      { message: 'Hi', details: 42 },
      { message: 'Hi', details: 'x'.repeat(LIMITS.details + 1) },
      { message: 'Hi', website: 42 }
    ]) {
      const response = await handleFeedback(post(body), services);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.deepEqual(kept, []);
  });

  it('refuses a body too long to be the dialog’s, without reading all of it', async () => {
    const { services, kept } = fake();
    const long = JSON.stringify({ message: 'x'.repeat(LIMITS.body) });
    assert.equal((await handleFeedback(post(long), services)).status, 413);
    // Sent in pieces, with no length given up front.
    const piece = new TextEncoder().encode('x'.repeat(16 * 1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        if (sent > 100) controller.close();
        else controller.enqueue(piece);
      }
    });
    const streamed = new Request(ADDRESS, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      duplex: 'half'
    } as RequestInit);
    assert.equal((await handleFeedback(streamed, services)).status, 413);
    assert.ok(sent < 20, `read ${sent} pieces`);
    assert.deepEqual(kept, []);
  });

  it('tells a bot that filled the honeypot it worked, and keeps nothing', async () => {
    const { services, kept } = fake();
    const response = await handleFeedback(
      post({ message: 'Cheap watches', website: 'https://example.com' }),
      services
    );
    assert.equal(response.status, 204);
    assert.deepEqual(kept, []);
  });

  it('limits each address before reading what it sent', async () => {
    const { services, kept, asked } = fake(1);
    const headers = { 'cf-connecting-ip': '203.0.113.7' };
    assert.equal((await handleFeedback(post({ message: 'One' }, headers), services)).status, 204);
    assert.equal((await handleFeedback(post('not json', headers), services)).status, 429);
    assert.deepEqual(asked, ['203.0.113.7', '203.0.113.7']);
    assert.equal(kept.length, 1);
  });

  it('answers 500 when the message cannot be kept, and logs only the error', async () => {
    const { services } = fake();
    const logged: unknown[][] = [];
    const error = console.error;
    console.error = (...args: unknown[]) => logged.push(args);
    try {
      const response = await handleFeedback(post({ message: 'Secret words' }), {
        ...services,
        keep: async () => {
          throw new Error('D1 is down');
        }
      });
      assert.equal(response.status, 500);
    } finally {
      console.error = error;
    }
    assert.deepEqual(logged, [['Feedback could not be kept:', 'D1 is down']]);
  });

  it('takes only JSON, and only POST', async () => {
    const { services, kept } = fake();
    const text = new Request(ADDRESS, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ message: 'Hi' })
    });
    assert.equal((await handleFeedback(text, services)).status, 415);
    const get = await handleFeedback(new Request(ADDRESS), services);
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST, OPTIONS');
    assert.deepEqual(kept, []);
  });
});

describe('who may post', () => {
  it('lets padbench.com post, as its own origin, with no CORS headers', async () => {
    const { services, kept } = fake();
    const response = await handleFeedback(
      post({ message: 'Hi' }, { origin: 'https://padbench.com' }),
      services
    );
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(kept.length, 1);
  });

  it('answers the app’s question before it posts, then lets it post', async () => {
    const { services, kept, asked } = fake();
    const origin = 'http://tauri.localhost';
    const preflight = await handleFeedback(
      new Request(ADDRESS, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type'
        }
      }),
      services
    );
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
    assert.equal(preflight.headers.get('access-control-allow-headers'), 'content-type');
    // Asking costs the address nothing.
    assert.deepEqual(asked, []);

    const response = await handleFeedback(post({ message: 'Hi' }, { origin }), services);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(kept.length, 1);
  });

  it('refuses any other site’s page', async () => {
    const { services, kept, asked } = fake();
    const response = await handleFeedback(
      post({ message: 'Hi' }, { origin: 'https://example.com' }),
      services
    );
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.deepEqual(asked, []);
    assert.deepEqual(kept, []);
  });
});

describe('the purge', () => {
  it('deletes what arrived more than a year before it runs', () => {
    assert.equal(purgeBefore(NOW), '2025-10-08T12:00:00.000Z');
  });
});
