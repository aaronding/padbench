import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The budget (docs/plan.md, Performance): no long task over 50 ms, and padbench's own work on the
// main thread, its script, style and layout, under 4 ms a frame at 60 fps, while a fast pad
// streams into the screen, its four cards drawing under it, as each details tab is opened and kept
// open. Painting is logged beside it but not judged: how long it holds the main thread depends on
// whether the browser has a GPU to draw canvases on, which a test machine may lack. The work is
// what padbench does once running, so the page warms up first, and each tab is judged by the
// best of three windows that each open it, since a busy machine only ever adds time.
//
// A fake engine sends the stream, through the same line parser recordings pass, rather than a
// recording, since it streams for as long as the test measures and answers the Polling rate card's
// request for every row (docs/plan.md, Recordings): a DualSense read at 1,000 reports a second, its
// sticks going round, its triggers pulled and let go, its gyroscope turning, a finger on its
// touchpad and a button that changes every 100 ms, in batches every 4 ms. Like the engine, it
// thins each batch to its first and last axis rows and its last motion and touch rows until asked
// for every row, as the Polling rate card asks. The time it takes to make its lines, which a real
// engine spends in its own process, is left out.

/** The engine's declaration of a DualSense read through its HID reader, from the samples. */
function hidDevice(): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/hid.jsonl', import.meta.url);
  return readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
}

/** Fakes the Tauri host with an engine whose one pad streams once `stream()` is called. */
async function fakeStreamingEngine(page: Page): Promise<void> {
  await page.addInitScript((declared: Record<string, unknown>) => {
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: { id: number } | undefined;
    let index = 0;
    let seq = 100;
    const engineNow = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      if (!channel) return;
      callbacks.get(channel.id)?.({ message: JSON.stringify({ ...message, seq: seq++ }), index });
      index++;
    };
    // What the measurement needs from the page: its frames, its longest task, and the time this
    // fake engine spends making its lines, which a real one spends in its own process.
    const w = window as unknown as { frames: number; longest: number; fakeMs: number };
    w.frames = 0;
    w.longest = 0;
    w.fakeMs = 0;
    const frame = () => {
      w.frames++;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.longest = Math.max(w.longest, entry.duration);
    }).observe({ type: 'longtask', buffered: true });
    const device: Record<string, unknown> = { ...declared, id: 1 };
    let stream = 'thinned';

    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback(callback: Callback) {
        const id = nextId++;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      async invoke(cmd: string, args: Record<string, unknown>) {
        if (cmd === 'engine_attach') {
          channel = args.channel as { id: number };
          index = 0;
          const req = args.req as number;
          setTimeout(() => {
            send({
              type: 'hello',
              req,
              session: 'e2e00002',
              protocol: '0.1',
              engine: '0.1.0',
              t: engineNow(),
              keyboard: false
            });
            send({ ...device, t: engineNow() - 10, n: 0, stream });
            send({ type: 'ack', req, ok: true, code: 'ok' });
          });
          return null;
        }
        if (cmd === 'engine_send') {
          // As the engine answers: a new stream with the device line and an ack, a clock request
          // with the engine's time.
          const command = args.command as { type: string; req: number; stream?: string };
          setTimeout(() => {
            if (command.type === 'stream') {
              // The pad's state as of the last row sent, so the rows after it follow on.
              stream = command.stream!;
              const state = { ...(device.state as object), held: held ? [1] : [] };
              send({ ...device, state, t: last || engineNow(), n: changes, stream });
              send({ type: 'ack', req: command.req, ok: true, code: 'ok' });
            } else {
              send({ type: 'clock', req: command.req, t: engineNow() });
            }
          });
          return null;
        }
        throw 'invalid_command';
      }
    };

    // The stream: every report's row, sent in batches every 4 ms.
    const REPORT_US = 1000;
    let changes = 0;
    let last = 0;
    let held = false;
    const round = (v: number) => Math.round(Math.max(0, Math.min(255, v)));
    (window as unknown as { stream: () => void }).stream = () => {
      last = engineNow();
      setInterval(() => {
        const start = performance.now();
        const now = engineNow();
        const a: number[][] = [];
        const m: number[][] = [];
        const c: number[][] = [];
        const b: number[][] = [];
        for (let t = last + REPORT_US; t <= now; t += REPORT_US) {
          const turn = (t / 1_000_000) * Math.PI;
          const x = 128 + Math.cos(turn) * 127;
          const y = 128 + Math.sin(turn) * 127;
          const pull = (Math.sin(turn * 2) + 1) * 127;
          a.push([t, round(x), round(y), round(255 - x), round(y), round(pull), round(255 - pull)]);
          m.push([t, 120, -40, 15, 0, 8192, 0, t & 0xffffffff]);
          c.push([t, 1, round(x) * 7, round(y) * 4, -1, 0, 0]);
          if (t % 100_000 < REPORT_US) {
            held = !held;
            b.push([t, 1, held ? 1 : 0]);
          }
          last = t;
        }
        if (a.length === 0) return;
        // Thinned, as the engine's stream is unless the Polling rate card asks for every row.
        const rows =
          stream === 'full'
            ? { a, m, c }
            : { a: a.length > 1 ? [a[0], a[a.length - 1]] : a, m: m.slice(-1), c: c.slice(-1) };
        const line = JSON.stringify({ type: 'batch', id: 1, n: changes, b, ...rows, seq: seq++ });
        changes += b.length;
        w.fakeMs += performance.now() - start;
        callbacks.get(channel!.id)?.({ message: line, index: index++ });
      }, 4);
    };
  }, hidDevice());
}

/** What the main thread did over `ms`, a frame at a time, from Chromium's own counts: padbench's
 * script, style and layout, and everything, painting too; and the longest task. `action` runs
 * at the start, so what it sets off is counted. */
async function measure(
  page: Page,
  ms: number,
  action: () => Promise<void> = async () => {}
): Promise<{ ownMs: number; allMs: number; longest: number }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const read = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const ms = (name: string) => metrics.find((metric) => metric.name === name)!.value * 1000;
    const counts = await page.evaluate(() => {
      const w = window as unknown as { frames: number; longest: number; fakeMs: number };
      const counts = { frames: w.frames, longest: w.longest, fakeMs: w.fakeMs };
      w.longest = 0;
      return counts;
    });
    const own = ms('ScriptDuration') + ms('RecalcStyleDuration') + ms('LayoutDuration');
    return { own: own - counts.fakeMs, all: ms('TaskDuration') - counts.fakeMs, ...counts };
  };
  const before = await read();
  await action();
  await page.waitForTimeout(ms);
  const after = await read();
  await cdp.detach();
  const frames = after.frames - before.frames;
  return {
    ownMs: (after.own - before.own) / frames,
    allMs: (after.all - before.all) / frames,
    longest: after.longest
  };
}

test('a fast pad streams into the screen within the budget, its cards drawing, with Raw closed and open', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeStreamingEngine(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'live');
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
  await page.evaluate(() => (window as unknown as { stream: () => void }).stream());
  const rawButton = page.getByRole('button', { name: 'Raw', exact: true });
  const states = ['closed', 'Raw'] as const;
  const setRaw = async (want: (typeof states)[number]) => {
    const open = (await rawButton.getAttribute('aria-expanded')) === 'true';
    if ((want === 'Raw') !== open) await rawButton.click();
  };

  // Warmed up: the stream started, and Raw opened and closed once.
  for (const state of ['Raw', 'closed'] as const) {
    await setRaw(state);
    await page.waitForTimeout(400);
  }
  for (const [i, state] of states.entries()) {
    // Each window toggles into the state from the other, so opening or closing Raw is judged too.
    const windows = [];
    for (let j = 0; j < 3; j++) {
      if (j > 0) {
        await setRaw(states[(i + 1) % states.length]);
        await page.waitForTimeout(400);
      }
      windows.push(await measure(page, 1500, () => setRaw(state)));
    }
    const ownMs = Math.min(...windows.map((w) => w.ownMs));
    const longest = Math.min(...windows.map((w) => w.longest));
    console.log(
      `${state}: ${windows.map((w) => w.ownMs.toFixed(2)).join(', ')} ms a frame of padbench's own, ` +
        `${windows.map((w) => w.allMs.toFixed(2)).join(', ')} ms with painting; longest task ` +
        `${longest} ms`
    );
    expect(longest, `a long task with Raw ${state}`).toBeLessThanOrEqual(50);
    expect(ownMs, `padbench's own work a frame with Raw ${state}`).toBeLessThan(4);
  }
});
