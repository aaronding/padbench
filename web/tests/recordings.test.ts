import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { phoneBrowser } from './phone';

// Recordings (docs/plan.md, Recordings): a pad from each source, faked in the page, is recorded
// through Record in its Raw tab and saved, then played back in a fresh page through Open
// recording, the only way the page plays one, among the debugging details, and the screen must
// show it as it showed the pad.

/** The debugging details are shown, as A B X Y Y B A would show them, so Open recording is in the
 * status bar. */
async function showDetails(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
}

/** The chosen controller's details. */
function card(page: Page) {
  return page.locator('article.controller');
}

async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name, exact: true }).click();
}

/** The Buttons card's tiles, as the screen shows them: each control, whether it is held, and
 * whether it has been pressed. */
async function buttons(page: Page): Promise<string[][]> {
  return page
    .locator('#stage ul.buttons li[data-control]')
    .evaluateAll((items) =>
      items.map((item) => [
        (item as HTMLElement).dataset.control!,
        (item as HTMLElement).dataset.pressed!,
        (item as HTMLElement).dataset.seen!
      ])
    );
}

/** Records the chosen controller through Record in its Raw tab while `play` plays it, then
 * stops and saves it from the stage's notice, and gives the saved file's path and name. */
async function record(
  page: Page,
  info: TestInfo,
  play: () => Promise<void>
): Promise<{ path: string; name: string }> {
  await openTab(page, 'Raw');
  await card(page).getByRole('button', { name: 'Record', exact: true }).click();
  const notice = page.locator('[data-notice="recording"]');
  await expect(notice.locator('.message')).toHaveText(/^Recording .+: 0:\d\d\./);
  await play();
  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Stop and save' }).click();
  const file = await download;
  const name = file.suggestedFilename();
  const path = info.outputPath(name);
  await file.saveAs(path);
  await expect(notice).toHaveCount(0);
  return { path, name };
}

/** Opens a recording through Open recording in the bottom bar, as anyone would. */
async function open(page: Page, path: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
}

/** Plays a saved recording in a fresh page, with no pad, waits for its end, and checks what marks
 * its pad as played back. */
async function playBack(page: Page, path: string, name: string): Promise<void> {
  await page.goto('/');
  await open(page, path);
  const notice = page.locator('[data-notice="playback"] .message');
  await expect(notice).toHaveText(`The recording ${name} has ended.`, { timeout: 10_000 });
  await expect(page.locator('#stage [data-pad-name] [data-recording]')).toHaveText('Recording');
}

/** Closes the recording from its notice, which takes its pad away. */
async function close(page: Page): Promise<void> {
  await page
    .locator('[data-notice="playback"]')
    .getByRole('button', { name: 'Close recording' })
    .click();
  await expect(page.locator('[data-notice="playback"]')).toHaveCount(0);
  await expect(page.locator('#stage [data-pad-name]')).toHaveCount(0);
}

test('a pad read through the Gamepad API plays back from its recording as it was read', async ({
  page
}, info) => {
  await showDetails(page);
  await page.addInitScript(() => {
    const pad = {
      id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    let connected = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null, null, null, null]
    });
    (window as unknown as { fakePad: unknown }).fakePad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(index: number, down: boolean) {
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      },
      tilt(index: number, value: number) {
        pad.axes[index] = value;
        pad.timestamp = performance.now();
      }
    };
  });
  type Pad = {
    press(index: number, down: boolean): void;
    tilt(index: number, value: number): void;
  };
  const press = (index: number, down: boolean) =>
    page.evaluate(
      ([index, down]) => (window as unknown as { fakePad: Pad }).fakePad.press(index, down),
      [index, down] as const
    );
  const tilt = (index: number, value: number) =>
    page.evaluate(
      ([index, value]) => (window as unknown as { fakePad: Pad }).fakePad.tilt(index, value),
      [index, value] as const
    );
  await page.goto('/');
  await page.evaluate(() =>
    (window as unknown as { fakePad: { connect(): void } }).fakePad.connect()
  );
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();

  const { path, name } = await record(page, info, async () => {
    const south = page.locator('#stage ul.buttons li[data-control="south"]');
    for (const down of [true, false, true, false]) {
      await press(0, down);
      await openTab(page, 'Controller');
      await expect(south).toHaveAttribute('data-pressed', String(down));
    }
    await press(1, true);
    await tilt(0, -0.5);
    await expect(page.locator('#stage ul.buttons li[data-control="east"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
  });
  expect(name).toMatch(/^padbench-gamepad-\d{8}-\d{6}\.jsonl$/);
  const header = JSON.parse(readFileSync(path, 'utf8').split('\n')[0]);
  expect(header).toMatchObject({ type: 'recording', format: 1, source: 'gamepad' });
  const live = await buttons(page);

  await playBack(page, path, name);
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  expect(await buttons(page)).toEqual(live);
  await expect(card(page).locator('[data-source="gamepad"]')).toHaveText(
    `Recorded through the Gamepad API, from ${name}`
  );
  // A recording takes no writes and has no source to choose.
  await expect(page.locator('#stage .pad-tools [data-vibrate]')).toHaveCount(0);
  await expect(
    page.locator('#stage .pad-tools').getByRole('group', { name: 'Read through' })
  ).toHaveCount(0);
  await openTab(page, 'Raw');
  await expect(card(page).locator('[data-record]')).toHaveCount(0);
  await close(page);
});

test('a DualSense read through WebHID plays back with its reports and its rate', async ({
  page
}, info) => {
  await showDetails(page);
  await page.addInitScript(() => {
    // One DualSense over USB, approved on an earlier visit, reporting every 4 ms as a real one
    // does, and read on the page, since a worker would see the browser's own WebHID.
    class FakeDevice extends EventTarget {
      vendorId = 0x054c;
      productId = 0x0ce6;
      productName = 'DualSense Wireless Controller';
      collections = [
        {
          usagePage: 1,
          usage: 5,
          inputReports: [{ reportId: 1, items: [{ reportSize: 8, reportCount: 63 }] }],
          outputReports: [{ reportId: 2, items: [{ reportSize: 8, reportCount: 47 }] }]
        }
      ];
      opened = false;
      async open() {
        this.opened = true;
      }
      async close() {
        this.opened = false;
      }
      async forget() {}
      async receiveFeatureReport() {
        return new DataView(new ArrayBuffer(41));
      }
      async sendReport() {}
    }
    const device = new FakeDevice();
    const report = new Array<number>(63).fill(0);
    report.splice(0, 4, 128, 128, 128, 128);
    report[7] = 0x08;
    setInterval(() => {
      if (!device.opened) return;
      const event = new Event('inputreport');
      Object.defineProperties(event, {
        device: { value: device },
        reportId: { value: 1 },
        data: { value: new DataView(Uint8Array.from(report).buffer) }
      });
      device.dispatchEvent(event);
    }, 4);
    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [device],
      requestDevice: async () => [device]
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
    (window as unknown as { press: (down: boolean) => void }).press = (down) => {
      report[7] = down ? 0x28 : 0x08;
    };
  });
  const press = (down: boolean) =>
    page.evaluate(
      (down) => (window as unknown as { press: (down: boolean) => void }).press(down),
      down
    );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();

  const { path, name } = await record(page, info, async () => {
    const south = page.locator('#stage ul.buttons li[data-control="south"]');
    await openTab(page, 'Controller');
    for (const down of [true, false, true, false]) {
      await press(down);
      await expect(south).toHaveAttribute('data-pressed', String(down));
    }
    // Long enough for a rate, counted once a second.
    await expect(card(page).locator('[data-rate]')).toHaveText(/^\d+ Hz$/);
    await page.waitForTimeout(1200);
  });
  const lines = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(lines[0]).toMatchObject({ source: 'webhid' });
  // Every report kept, each in a batch line of its own.
  expect(lines.filter((line) => line.type === 'batch' && line.r).length).toBeGreaterThan(100);
  expect(lines.some((line) => line.type === 'rate')).toBe(true);
  const live = await buttons(page);

  // Played on a page with no WebHID device at all.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => undefined });
  });
  await playBack(page, path, name);
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  expect(await buttons(page)).toEqual(live);
  await expect(card(page).locator('[data-rate]')).toHaveText(/^\d+ Hz$/);
  // Nothing of WebHID's own: no Forget, and no guided capture, with nobody holding the pad.
  await expect(card(page).locator('[data-source="webhid"]')).toHaveText(/^Recorded through WebHID/);
  await expect(card(page).getByRole('button', { name: 'Forget' })).toHaveCount(0);
  await openTab(page, 'Raw');
  await card(page).getByText('Raw reports').click();
  await expect(card(page).locator('.raw-reports table caption')).toHaveText(
    'Report 0x01: 63 bytes'
  );
  await expect(card(page).getByRole('button', { name: 'Start a guided capture' })).toHaveCount(0);
  // No light test or trigger effects for a recording, though it is drawn as a DualSense.
  await expect(page.locator('#stage [data-tool="light"]')).toHaveCount(0);
  await close(page);
});

test('a keyboard read in its test area plays back by its controls', async ({ page }, info) => {
  await showDetails(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Use a keyboard as a controller' }).click();
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Keyboard');

  const { path, name } = await record(page, info, async () => {
    await openTab(page, 'Controller');
    const area = page.getByRole('application', { name: 'Keyboard test area' });
    await area.focus();
    for (const key of ['ShiftLeft', 'KeyZ', 'ShiftLeft', 'ArrowUp']) {
      await page.keyboard.down(key);
      await page.keyboard.up(key);
    }
    await page.keyboard.down('KeyV');
    await page.keyboard.up('KeyV');
    await expect(page.locator('#stage ul.buttons li[data-control="dpad_up"]')).toHaveAttribute(
      'data-seen',
      'true'
    );
    await page.keyboard.press('Escape');
  });
  const text = readFileSync(path, 'utf8');
  expect(JSON.parse(text.split('\n')[0])).toMatchObject({ source: 'keyboard' });
  // Control ids only, never a key.
  for (const key of ['ShiftLeft', 'KeyZ', 'ArrowUp', 'KeyV']) expect(text).not.toContain(key);
  const live = await buttons(page);

  await playBack(page, path, name);
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Keyboard');
  expect(await buttons(page)).toEqual(live);
  // Nothing is read from a recording: no test area, no mapping, and keyboard mode stays off.
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(0);
  await expect(page.getByText('Key mapping')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Use a keyboard as a controller' })
  ).toHaveAttribute('aria-pressed', 'false');
  await close(page);
});

test("a pad recorded with its sticks' range assumed plays back with their figures as estimates", async ({
  page
}, info) => {
  await showDetails(page);
  // The engine's declaration of a copy of a Switch Pro Controller, from the samples: its memory
  // blank, so its sticks are declared with the default range, assumed. A recording of it alone.
  const sample = new URL('../../shared/protocol/messages/switch-pro.jsonl', import.meta.url);
  const copy = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === 2);
  const path = info.outputPath('copy.jsonl');
  const lines = [
    { type: 'recording', format: 1, protocol: '0.11', source: 'engine', t: 0 },
    { ...copy, seq: 1, t: 0 }
  ];
  writeFileSync(path, lines.map((line) => JSON.stringify(line) + '\n').join(''));
  await playBack(page, path, 'copy.jsonl');
  await expect(page.locator('#stage [data-tile="sticks"] [data-sticks-note]')).toHaveText(
    "≈ Estimates: these sticks were recorded without the pad's own calibration."
  );
});

test('a DualSense the app reads plays back on the website as the app showed it', async ({
  page
}, info) => {
  await showDetails(page);
  // The engine's declaration of a DualSense read through its HID reader, from the samples.
  const sample = new URL('../../shared/protocol/messages/hid.jsonl', import.meta.url);
  const declared = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
  await page.addInitScript((declared: Record<string, unknown>) => {
    // Tauri's page side, and an engine with one pad, at rest, that answers what the page asks.
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: { id: number } | undefined;
    let index = 0;
    let seq = 100;
    let changes = 0;
    const engineNow = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      if (!channel) return;
      callbacks.get(channel.id)?.({ message: JSON.stringify({ ...message, seq: seq++ }), index });
      index++;
    };
    const axes = (declared.axes as unknown[]).map(() => 0);
    const state = declared.state as Record<string, unknown>;
    const device = { ...declared, id: 1, state: { ...state, held: [], axes } };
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
              session: 'e2e0000r',
              protocol: '0.8',
              engine: '0.1.0',
              t: engineNow(),
              keyboard: false
            });
            stream = 'thinned';
            send({ ...device, t: engineNow() - 10, n: changes, stream });
            send({ type: 'ack', req, ok: true, code: 'ok' });
          });
          return null;
        }
        const command = args.command as { type: string; req: number; stream?: string };
        setTimeout(() => {
          if (command.type === 'clock') {
            send({ type: 'clock', req: command.req, t: engineNow() });
            return;
          }
          if (command.type === 'stream') {
            stream = command.stream!;
            send({ ...device, t: engineNow(), n: changes, stream });
          }
          send({ type: 'ack', req: command.req, ok: true, code: 'ok' });
        });
        return null;
      }
    };
    (window as unknown as { press: (index: number, down: boolean) => void }).press = (i, down) => {
      const t = engineNow();
      send({
        type: 'batch',
        id: 1,
        n: changes++,
        b: [[t, i, down ? 1 : 0]],
        a: [],
        r: [{ t, id: 1, data: down ? '01' : '00' }]
      });
      send({ type: 'rate', id: 1, t, hz: 250, kind: 'reports', windowUs: 1_000_000 });
    };
  }, declared);
  const press = (index: number, down: boolean) =>
    page.evaluate(
      ([index, down]) =>
        (window as unknown as { press: (index: number, down: boolean) => void }).press(index, down),
      [index, down] as const
    );
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'live');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();

  const { path, name } = await record(page, info, async () => {
    await openTab(page, 'Controller');
    const south = page.locator('#stage ul.buttons li[data-control="south"]');
    // The HID reader's order, from the pad's report: south is its second button.
    for (const down of [true, false, true]) {
      await press(1, down);
      await expect(south).toHaveAttribute('data-pressed', String(down));
    }
    await expect(card(page).locator('[data-rate]')).toHaveText('250 Hz');
  });
  expect(JSON.parse(readFileSync(path, 'utf8').split('\n')[0])).toMatchObject({ source: 'engine' });
  const live = await buttons(page);

  // On the website, with no app around it: the recording is the engine's reading still.
  const website = await page.context().newPage();
  await playBack(website, path, name);
  expect(await buttons(website)).toEqual(live);
  await expect(card(website).locator('[data-rate]')).toHaveText('250 Hz');
  await expect(card(website).locator('[data-source="engine"]')).toHaveText(
    `Recorded through the PadBench engine, from ${name}`
  );
  // Its south is still held, as it was when the recording stopped.
  await expect(website.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await openTab(website, 'Raw');
  await expect(card(website).getByText('Send every sample (no thinning)')).toHaveCount(0);
});

test('Open recording is one of the debugging details, in the status bar before any pad', async ({
  page
}) => {
  await page.goto('/');
  const bar = page.getByRole('contentinfo');
  await expect(bar.getByRole('link', { name: 'About' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Open recording' })).toHaveCount(0);
  await showDetails(page);
  await page.reload();
  await expect(bar.getByRole('button', { name: 'Open recording' })).toBeVisible();
});

test("Open recording in a phone's menu refuses a file that is no recording", async ({
  page
}, info) => {
  await showDetails(page);
  await phoneBrowser(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const path = info.outputPath('notes.jsonl');
  writeFileSync(path, '{"type":"hello"}\n');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
  const notice = page.locator('[data-notice="playback"]');
  await expect(notice.locator('.message')).toHaveText('notes.jsonl is not a PadBench recording.');
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});
