import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { PROTOCOL } from '../src/lib/input/contract';
import { phoneBrowser } from './phone';

// Recordings (docs/plan.md, Recordings): a pad from each source, faked in the page, is recorded
// through Record in its Raw tab and saved, then played back in a fresh page through Open
// recording, the only way the page plays one, among the debugging details, and the screen must
// show it as it showed the pad. Other tests write a recording as Record saves one, from the lines
// a source delivers, and check a pad played back is shown as a pad of its source would be, in
// every part of the screen: its drawing, its cards, its tabs, the pad tools and the games.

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

/** A device's declaration from the engine's samples. */
function sample(file: string, id = 1): Record<string, unknown> {
  const url = new URL(`../../shared/protocol/messages/${file}`, import.meta.url);
  return readFileSync(url, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === id);
}

/** Writes a recording as Record saves one: its header, from time 0, then `lines`, as the
 * source reading the pad delivered them, each given its `seq`. Gives the file's path. */
function writeRecording(
  info: TestInfo,
  name: string,
  source: string,
  lines: Record<string, unknown>[]
): string {
  const path = info.outputPath(name);
  const header = { type: 'recording', format: 1, protocol: PROTOCOL, source, t: 0 };
  const body = lines.map((line, i) => ({ ...line, seq: i + 1 }));
  writeFileSync(path, [header, ...body].map((line) => JSON.stringify(line) + '\n').join(''));
  return path;
}

/** A recording's lines for device 1 from what its source read: a batch for each 20 ms that has
 * anything in it, as the engine sends about 60 a second, of button changes `[t, index, value]`,
 * axis, touch and motion rows and battery readings, and the `rate` lines, each in its place. */
function batches(read: {
  b?: number[][];
  a?: number[][];
  c?: number[][];
  m?: number[][];
  p?: { t: number; level: number; status: string }[];
  rates?: { t: number; hz: number }[];
}): Record<string, unknown>[] {
  const window = (t: number) => Math.ceil(t / 20_000);
  const lines = new Map<number, { b: number[][]; a: number[][]; c: number[][]; m: number[][] }>();
  const batch = (t: number) => {
    const at = window(t);
    if (!lines.has(at)) lines.set(at, { b: [], a: [], c: [], m: [] });
    return lines.get(at)!;
  };
  for (const list of ['b', 'a', 'c', 'm'] as const) {
    for (const row of read[list] ?? []) batch(row[0])[list].push(row);
  }
  for (const p of read.p ?? []) batch(p.t);
  const battery = new Map((read.p ?? []).map((p) => [window(p.t), p]));
  const out: { at: number; line: Record<string, unknown> }[] = [];
  let n = 0;
  for (const at of [...lines.keys()].sort((a, b) => a - b)) {
    const { b, a, c, m } = lines.get(at)!;
    const p = battery.get(at);
    const line = { type: 'batch', id: 1, n, b, a, ...(c.length && { c }), ...(m.length && { m }) };
    out.push({ at: at * 20_000, line: { ...line, ...(p && { p }) } });
    n += b.length;
  }
  for (const { t, hz } of read.rates ?? []) {
    out.push({ at: t, line: { type: 'rate', id: 1, t, hz, kind: 'reports', windowUs: 1_000_000 } });
  }
  return out.sort((x, y) => x.at - y.at).map(({ line }) => line);
}

/** The Gamepad API's values times 2^24, as a recording of it carries them. */
const SCALE = 2 ** 24;

/**
 * A DualSense the Gamepad API read, declared as Record writes it: what the browser reported, its
 * axes' range and values times 2^24, and its buttons in the standard mapping's order, its
 * triggers among the axes: ✕ 0, ○ 1, □ 2, △ 3, then L1, R1, Create, Options, L3, R3, up 10,
 * down 11, left 12, right 13 and PS 14.
 */
function gamepadDualSense(): Record<string, unknown> {
  const ids = (
    'south east west north left_shoulder right_shoulder back start left_stick right_stick ' +
    'dpad_up dpad_down dpad_left dpad_right guide'
  ).split(' ');
  const axis = (id: string, raw: string, min: number) => {
    return { id, raw, min, max: SCALE, center: 0, inverted: false };
  };
  return {
    type: 'device',
    id: 1,
    t: 0,
    name: 'DualSense Wireless Controller',
    vendor: 0x054c,
    product: 0x0ce6,
    bus: 'unknown',
    // B6 and B7, the triggers, are among the axes.
    buttons: ids.map((id, i) => ({ id, raw: `B${i < 6 ? i : i + 2}` })),
    axes: [
      axis('leftx', 'A0', -SCALE),
      axis('lefty', 'A1', -SCALE),
      axis('rightx', 'A2', -SCALE),
      axis('righty', 'A3', -SCALE),
      axis('left_trigger', 'B6', 0),
      axis('right_trigger', 'B7', 0)
    ],
    caps: {
      buttonChanges: { kind: 'sampled', intervalUs: 16_667 },
      reportRate: 'none',
      touch: 'none',
      motion: 'none',
      battery: 'none'
    },
    state: { held: [], axes: [0, 0, 0, 0, 0, 0] },
    n: 0,
    stream: 'full',
    reported: {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      xinput: false
    },
    scale: SCALE
  };
}

/** Opens a recording, then a game from Games for its pad, before the recording's input comes;
 * and checks the game's top card names the source plainly, as it does for a pad played back,
 * where for a pad the Gamepad API reads live it says what that source can miss, and offers
 * WebHID. */
async function playGame(page: Page, path: string, game: string, title: string) {
  await page.goto('/');
  await open(page, path);
  await expect(page.locator('#stage [data-pad-name] [data-recording]')).toHaveText('Recording');
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: game, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: title });
  const note = dialog.locator('[data-source-note]');
  const words = note.locator('[data-reading="gamepad"]');
  await expect(words).toHaveText(/^Reading Sony DualSense through the Gamepad API\./);
  await expect(words).not.toContainText('a quick input can be missed');
  await expect(note.getByRole('button', { name: 'Use WebHID' })).toHaveCount(0);
  return dialog;
}

/** A stick's value on a DualSense's axes, from 0 to 255 with 128 at centre, for one from −1 to 1:
 * 127 steps above centre and 128 below. */
function byte(value: number): number {
  return Math.round(128 + value * (value < 0 ? 128 : 127));
}

/**
 * Writes a recording of a DualSense the app's HID reader read, two seconds long: its left stick
 * turned once round its gate at full travel and let go a little off centre; □ let go and pressed
 * again within 3 ms; its battery charging; the pad tilted nose up the whole time; then ○ pressed
 * and let go after 123.4 ms, and, as it ends, ✕ and up held, the right stick pushed right, L2
 * pulled to three quarters and back to half, and a finger on the touchpad.
 */
function dualSense(info: TestInfo): string {
  const declared = sample('hid.jsonl');
  // Nose up 30°: gravity's 1 g, 8192 at the sensors' ±4 g, split between their y and z; the
  // sensors' clock counts 3 MHz.
  const tilted = (t: number) => [0, 0, 0, 0, 7094, -4096, (t * 3) % 2 ** 32];
  const axes = (t: number) => {
    const turn = ((t - 100_000) / 720_000) * 2 * Math.PI;
    const left =
      t < 100_000
        ? [128, 128]
        : t < 820_000
          ? [byte(Math.cos(turn)), byte(Math.sin(turn))]
          : [133, 128];
    const right = t < 1_800_000 ? [128, 128] : [255, 128];
    const l2 = t < 1_800_000 ? 0 : t < 1_850_000 ? 191 : 128;
    return [...left, ...right, l2, 0];
  };
  const times = (from: number, to: number, step: number) =>
    Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
  return writeRecording(info, 'dualsense.jsonl', 'engine', [
    {
      ...declared,
      id: 1,
      t: 0,
      n: 0,
      state: {
        held: [],
        axes: axes(0),
        touch: [-1, 0, 0, -1, 0, 0],
        motion: tilted(0),
        battery: { level: 10, status: 'full' }
      }
    },
    ...batches({
      // In the HID reader's order: □ 0, ✕ 1, ○ 2, and up 13.
      b: [
        [1_000_000, 0, 1],
        [1_040_000, 0, 0],
        [1_043_000, 0, 1],
        [1_080_000, 0, 0],
        [1_600_000, 2, 1],
        [1_723_400, 2, 0],
        [1_900_000, 1, 1],
        [1_910_000, 13, 1]
      ],
      a: times(2000, 2_000_000, 2000).map((t) => [t, ...axes(t)]),
      c: [[1_920_000, 4, 960, 540, -1, 0, 0]],
      m: times(4000, 2_000_000, 4000).map((t) => [t, ...tilted(t)]),
      p: [{ t: 1_200_000, level: 6, status: 'charging' }],
      rates: [
        { t: 1_000_000, hz: 250 },
        { t: 2_000_000, hz: 250 }
      ]
    })
  ]);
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
  await expect(page.locator('#stage [data-tool="triggers"]')).toHaveCount(0);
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

test('a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad', async ({
  page
}, info) => {
  await showDetails(page);
  const path = dualSense(info);
  await playBack(page, path, 'dualsense.jsonl');
  const drawn = (selector: string) => page.locator(`#stage .live-pad ${selector}`);
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="east"]')).not.toHaveClass(/pressed/);
  await expect(drawn('[data-control="dpad_up"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="dpad_down"]')).not.toHaveClass(/pressed/);
  await expect(drawn('[data-stick="right"]')).toHaveClass(/moved/);
  await expect(drawn('[data-stick="right"] .knob')).toHaveCSS('--x', '1');
  await expect(drawn('[data-stick="left"]')).not.toHaveClass(/moved/);
  await expect(drawn('[data-control="left_trigger"] .rise')).toHaveCSS('--value', /^0\.50/);
  await expect(drawn('[data-control="left_trigger"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="right_trigger"] .rise')).toHaveCSS('--value', '0');
  // Between its shoulders: over USB, its battery charging at 60%.
  const status = page.locator('.stage .pad-status');
  await expect(status.locator('[data-connection="usb"]')).toBeVisible();
  await expect(status).toHaveText(/USB\s*60%/);
  await expect(status.locator('.battery .bolt')).toHaveCount(1);
  await expect(status.locator('.battery .visually-hidden')).toHaveText('60%, charging');
  // One finger down, the other contact empty.
  await expect(page.locator('.stage [data-finger="0"]')).toHaveAttribute('visibility', 'visible');
  await expect(page.locator('.stage [data-finger="1"]')).toHaveAttribute('visibility', 'hidden');
});

test('a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt', async ({
  page
}, info) => {
  await showDetails(page);
  const path = dualSense(info);
  await page.goto('/');
  await open(page, path);
  // ○ was let go near the end, so its press time shows as the recording ends, and fades.
  await expect(page.locator('#stage [data-press-times="east"] .time')).toHaveText('123.4 ms');
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    'The recording dualsense.jsonl has ended.'
  );
  const tiles = page.locator('#stage ul.buttons');
  await expect(tiles.locator('li.chattered')).toHaveCount(1);
  await expect(tiles.locator('li[data-control="west"]')).toHaveClass(/chattered/);

  const figure = (side: string, name: string) =>
    page.locator(`#stage [data-tile="sticks"] [data-figure="${name}"][data-side="${side}"]`);
  const drift = figure('left', 'drift').locator('[data-drift]');
  // Round its gate at full travel, to within the half step its eight bits round to.
  await expect(figure('left', 'edge')).toHaveText('100%–101%');
  await expect(figure('left', 'error')).toHaveText('0.4%');
  await expect(drift).toHaveText('3.9%');

  const meter = page.locator('[data-meter="left_trigger"]');
  await expect(meter.locator('.value')).toHaveText('50%');
  await expect(meter).toHaveClass(/on/);
  await expect(meter.locator('.high')).toHaveCSS('--high', /^0\.749/);
  const l2 = page.getByRole('meter', { name: 'L2' });
  await expect(l2).toHaveAttribute('aria-valuetext', '50%, lowest 0%, highest 75%');

  const rate = page.locator('#stage [data-tile="rate"]');
  await expect(rate).toContainText('250 Hz');
  await expect(rate).toContainText('Highest 250 Hz');
  await expect(page.locator('[data-tile="motion"]')).toContainText(/Pitch\s*30\.0°\s*Roll\s*0\.0°/);

  // Reset, in the Sticks card, forgets what the sticks and the triggers reached, to be measured
  // again: until the left stick is let go once more, where it rests stands in for a release.
  await page
    .locator('#stage [data-tile="sticks"]')
    .getByRole('button', { name: 'Reset', exact: true })
    .click();
  await expect(figure('left', 'edge')).toHaveText('Rotate slowly');
  await expect(figure('left', 'error')).toHaveText('—');
  await expect(drift).toHaveText('3.9%');
  await expect(l2).toHaveAttribute('aria-valuetext', '50%');

  // Every bounce, in the Raw tab, lists □'s.
  await openTab(page, 'Raw');
  const every = page.locator('#details [data-bounces]');
  await every.getByText('Every bounce').click();
  await expect(every.locator('li')).toHaveCount(1);
  await expect(every.locator('li')).toContainText('released for 3 ms');
});

test('a DualSense played back says in its Raw tab what its source reported and measures, and each control and axis as it ended', async ({
  page
}, info) => {
  await showDetails(page);
  await playBack(page, dualSense(info), 'dualsense.jsonl');
  await openTab(page, 'Raw');
  const tab = card(page);
  // What the engine reported of it, and its touchpad, motion and battery as they ended.
  await expect(tab.locator('section.reported')).toContainText('"DualSense Wireless Controller"');
  await expect(tab.locator('[data-touch]')).toHaveText('Finger 4 at 960, 540');
  await expect(tab.locator('[data-motion]')).toHaveText('Uncalibrated, so values are approximate');
  await expect(tab.locator('[data-battery]')).toHaveText('Level 6 of 10, charging');
  await expect(tab.locator('ul.measures li')).toHaveText([
    'Button changes: every one',
    'Polling rate: every report'
  ]);
  // Each control and axis as it ended: ✕ and up held, the left stick resting off centre, the
  // right one pushed right, and L2 at half.
  const button = (id: string) => tab.locator(`[data-raw-buttons] [data-control="${id}"]`);
  await expect(button('south')).toHaveClass(/held/);
  await expect(button('south').locator('.value')).toHaveText('1');
  await expect(button('dpad_up').locator('.value')).toHaveText('1');
  await expect(button('east').locator('.value')).toHaveText('0');
  const axis = (id: string) => tab.locator(`[data-raw-axes] [data-control="${id}"] .value`);
  await expect(axis('leftx')).toHaveText('133');
  await expect(axis('rightx')).toHaveText('255');
  await expect(axis('left_trigger')).toHaveText('128');
  await expect(tab.locator('.readout [data-axis="rightx"] .value')).toHaveText('100% (255)');
});

test("a pad at an XInput pad's ids played back is asked which pad it is, drawn in the layout chosen, and copies its details", async ({
  page,
  context
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await showDetails(page);
  // The engine's XInput pad, from the samples, at the ids every XInput pad presents: a recording
  // of it at rest.
  const declared = sample('devices.jsonl', 4);
  const path = writeRecording(info, 'xinput.jsonl', 'engine', [
    { ...declared, id: 1, t: 0, n: 0, state: { held: [], axes: [0, 0, 0, 0, 0, 0] } }
  ]);
  await playBack(page, path, 'xinput.jsonl');
  const heading = page.locator('#stage [data-pad-name]');
  await expect(heading.locator('.about')).toContainText(
    'Presents as Microsoft Xbox 360 Controller'
  );

  // Its Controller tab asks which pad it is, and the answer names it.
  await openTab(page, 'Controller');
  const question = card(page).locator('[data-question="which-pad"]');
  await expect(question).toBeVisible();
  await question.locator('button[data-model="gp2040-ce"]').click();
  await expect(question).toHaveCount(0);
  await expect(card(page).locator('dd[data-model="gp2040-ce"]')).toBeVisible();
  await expect(heading.locator('.name')).toHaveText('Open Stick Community GP2040-CE');

  // Layout draws it as chosen, with the labels chosen on the drawing.
  const layout = page.locator('#stage').getByRole('button', { name: 'Layout', exact: true });
  await layout.click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Arcade stick', exact: true })
    .click();
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
  await page
    .locator('#stage .frame')
    .getByRole('group', { name: 'Labels', exact: true })
    .getByRole('button', { name: 'PlayStation', exact: true })
    .click();
  await expect(layout).toHaveAttribute('title', 'Arcade stick · PlayStation');
  await expect(
    page.locator('#stage ul.buttons li[data-control="south"] .control-label')
  ).toHaveText('✕');

  // Copy details copies the pad played back, and says where it plays from.
  const send = card(page).locator('[data-send]');
  await send.getByRole('button', { name: 'Copy details' }).click();
  await expect(send.getByRole('button', { name: 'Copied' })).toBeVisible();
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
  expect(text).toMatch(/^Source: the PadBench engine$/m);
  expect(text).toMatch(/^Played from the recording xinput\.jsonl$/m);
  expect(text).toMatch(/^Key: 045e:028e$/m);
  expect(text).toMatch(/^Model: gp2040-ce$/m);
  expect(text).toMatch(/^Presents as: Microsoft Xbox 360 Controller$/m);
  expect(text).toMatch(/^Controls seen: 0 of 17 · chatter: 0$/m);
  expect(text).toMatch(/^Button changes: sampled every 1\.0 ms/m);
});

test('a pad played back stands beside one read now, a tab each, its own marked, and input chooses which shows', async ({
  page
}, info) => {
  await showDetails(page);
  // A DualSense the Gamepad API reads now, its ✕ pressed by the test.
  await page.addInitScript(() => {
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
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
      press(down: boolean) {
        pad.buttons[0] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      }
    };
  });
  type Pad = { connect(): void; press(down: boolean): void };
  const press = (down: boolean) =>
    page.evaluate((down) => (window as unknown as { fakePad: Pad }).fakePad.press(down), down);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { fakePad: Pad }).fakePad.connect());
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
  const marked = page.locator('#stage [data-pad-name] [data-recording]');
  await expect(marked).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');

  // A recording of another DualSense, which the app read, its ✕ pressed and let go after half a
  // second: a pad of its own, never linked to the one read now, its tab marked as played from a
  // recording, and chosen by its input.
  const declared = sample('hid.jsonl');
  const path = writeRecording(info, 'other.jsonl', 'engine', [
    { ...declared, id: 1, t: 0, n: 0 },
    ...batches({
      b: [
        [500_000, 1, 1],
        [600_000, 1, 0]
      ]
    })
  ]);
  await open(page, path);
  await expect(tabs.nth(1).locator('[data-recording]')).toHaveText('played from a recording');
  await expect(tabs.nth(0).locator('[data-recording]')).toHaveCount(0);
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(marked).toHaveText('Recording');
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    'The recording other.jsonl has ended.'
  );

  // Once it has had none for two seconds, the pad read now chooses itself by its input, and the
  // recording's tab chooses it again.
  await page.waitForTimeout(2_100);
  await press(true);
  await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(marked).toHaveCount(0);
  await press(false);
  await tabs.nth(1).click();
  await expect(marked).toHaveText('Recording');

  // All draws both, and a caption goes back to one.
  await page.getByRole('button', { name: 'All 2' }).click();
  await expect(page.locator('.stage .live-pad')).toHaveCount(2);
  await page.locator('.stage figcaption').getByRole('button').nth(1).click();
  await expect(page.locator('.stage .live-pad')).toHaveCount(1);
  await expect(marked).toHaveText('Recording');
});

test('a keyboard played back plays the SOCD check from its Opposite directions card, reporting both of each pair', async ({
  page
}, info) => {
  await showDetails(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Use a keyboard as a controller' }).click();
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Keyboard');

  // Three seconds at rest, which leave time to start the check as it plays back, then the check's
  // eight steps, each ended by the attack button, ✕, as the check asks.
  const { path, name } = await record(page, info, async () => {
    await openTab(page, 'Controller');
    await page.getByRole('application', { name: 'Keyboard test area' }).focus();
    await page.waitForTimeout(3_000);
    const keys = page.keyboard;
    for (const [pressed, released] of [
      [['ArrowLeft', 'ArrowRight'], []],
      [[], ['ArrowLeft']],
      [['ArrowLeft'], []],
      [[], ['ArrowRight']],
      [['ArrowUp', 'ArrowDown'], ['ArrowLeft']],
      [[], ['ArrowUp']],
      [['ArrowUp'], []],
      [[], ['ArrowDown']]
    ]) {
      for (const key of released) await keys.up(key);
      for (const key of pressed) await keys.down(key);
      await keys.press('ShiftLeft');
    }
    await keys.up('ArrowUp');
    await page.keyboard.press('Escape');
  });

  await page.goto('/');
  await open(page, path);
  const card = page.locator('#stage [data-tile="socd"]');
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Not checked');
  await card.getByRole('button', { name: 'Check', exact: true }).click();
  const socd = page.locator('#socd');
  await expect(page.locator('[data-socd-step]')).toContainText('Hold left, add right');
  // Nothing is read from a recording, so the dialog has no test area: the recording plays it.
  await expect(socd.getByRole('application')).toHaveCount(0);
  await expect(socd.locator('[aria-live="polite"]')).toHaveText(
    'Checked. Left + right: Both reported. Up + down: Both reported.',
    { timeout: 10_000 }
  );
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    `The recording ${name} has ended.`
  );
  await page.locator('[data-dialog="socd"]').getByRole('button', { name: 'Close' }).click();
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Both reported');
  await expect(card.locator('[data-socd="vertical"]')).toHaveText('Both reported');
});

test("a recording's notice stays first while it is open, a hidden page's or a guessed layout's waiting behind it", async ({
  page
}, info) => {
  await showDetails(page);
  // A pad the Gamepad API reads, recorded while its page was hidden for over a second.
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
    (window as unknown as { connect: () => void }).connect = () => {
      connected = true;
      const event = new Event('gamepadconnected');
      Object.defineProperty(event, 'gamepad', { value: pad });
      window.dispatchEvent(event);
    };
  });
  const visibility = (state: 'hidden' | 'visible') =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await page.goto('/');
  await page.evaluate(() => (window as unknown as { connect: () => void }).connect());
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  const { path, name } = await record(page, info, async () => {
    await visibility('hidden');
    await page.waitForTimeout(1_200);
    await visibility('visible');
    await expect(page.locator('[data-notice="recording"] .more')).toHaveText('+1 more');
  });
  // The recording keeps the gap, that it lost everything, and why.
  const gap = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .find((line) => line.type === 'gap');
  expect(gap).toMatchObject({ lost: 'all', cause: 'hidden' });
  expect(gap.to - gap.from).toBeGreaterThanOrEqual(1_000_000);

  // Played back, the notice of it waits behind the recording's own, which only Close recording
  // takes away, with the pad it plays.
  await playBack(page, path, name);
  const notice = page.locator('[data-notice]');
  await expect(notice).toHaveAttribute('data-notice', 'playback');
  await expect(notice.locator('.more')).toHaveText('+1 more');
  await close(page);
  await expect(notice).toHaveCount(0);

  // A pad the engine read at no ids and with no name, which nothing places: drawn by a guess, as
  // a pad with Xbox labels, the notice that says so waiting behind the recording's too.
  const unplaced = writeRecording(info, 'unplaced.jsonl', 'engine', [
    { ...sample('devices.jsonl', 6), id: 1, t: 0 }
  ]);
  await open(page, unplaced);
  await expect(notice).toHaveAttribute('data-notice', 'playback');
  await expect(notice.locator('.more')).toHaveText('+1 more');
  await expect(page.locator('.stage .live-pad .pad-drawing')).toHaveAttribute('data-layout', 'pad');
  await expect(
    page.locator('#stage').getByRole('button', { name: 'Layout', exact: true })
  ).toHaveAttribute('title', 'Pad · Xbox');
  await close(page);
  await expect(notice).toHaveCount(0);
});

// Each game reads a pad played back as it reads the pad live. Each recording leaves four seconds
// before its input, time to open the game, whose code loads as it first opens.

test('the fighting-game test reads a pad played back, and marks the command it plays performed @games', async ({
  page
}, info) => {
  await showDetails(page);
  // Down, down and forward, forward, then □, a punch: 236P.
  const path = writeRecording(info, 'fight.jsonl', 'gamepad', [
    gamepadDualSense(),
    ...batches({
      b: [
        [4_000_000, 11, 1],
        [4_033_000, 13, 1],
        [4_067_000, 11, 0],
        [4_100_000, 13, 0],
        [4_100_000, 2, 1],
        [4_133_000, 2, 0]
      ]
    })
  ]);
  const dialog = await playGame(page, path, 'Fighting game', 'Fighting-game test');
  await expect(dialog.locator('[data-history]')).toBeAttached();
  const row = dialog.locator('li[data-motion="236"]');
  await expect(row).toHaveAttribute('data-performed', 'true', { timeout: 10_000 });
  await expect(row).toContainText('236P,');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
});

test("the shoot 'em up test reads a pad played back, whose d-pad flies the plane @games", async ({
  page
}, info) => {
  await showDetails(page);
  // Up and left held together for a second.
  const path = writeRecording(info, 'shmup.jsonl', 'gamepad', [
    gamepadDualSense(),
    ...batches({
      b: [
        [4_000_000, 10, 1],
        [4_000_000, 12, 1],
        [5_000_000, 10, 0],
        [5_000_000, 12, 0]
      ]
    })
  ]);
  const dialog = await playGame(page, path, "Shoot 'em up", "Shoot 'em up test");
  const field = dialog.locator('[data-field]');
  await expect(field).toBeVisible();
  const planeAt = async () => {
    const [x, y] = ((await field.getAttribute('data-plane')) ?? '').split(' ').map(Number);
    return { x, y };
  };
  const start = await planeAt();
  await expect.poll(async () => (await planeAt()).x, { timeout: 10_000 }).toBeLessThan(start.x);
  await expect.poll(async () => (await planeAt()).y).toBeLessThan(start.y);
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('steering')).toHaveText('D-pad');
  await expect(reading('diagonals')).toHaveText('1 of 4');
});

test('the first-person shooter test reads a pad played back, whose right stick turns the view @games', async ({
  page
}, info) => {
  // Drawn in software where there is no GPU, the view takes a few frames a second.
  test.slow();
  await showDetails(page);
  // The right stick pushed right, by the finest step, half way and all the way, half a second
  // each, so a slow frame reads every one, then let go.
  const path = writeRecording(info, 'shooter.jsonl', 'gamepad', [
    gamepadDualSense(),
    ...batches({
      a: [0.01, 0.5, 1, 1, 0].map((x, i) => [
        4_000_000 + i * 500_000,
        0,
        0,
        Math.round(x * SCALE),
        0,
        0,
        0
      ])
    })
  ]);
  const dialog = await playGame(page, path, 'First-person shooter', 'First-person shooter test');
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('reach')).toHaveText('100%', { timeout: 15_000 });
  await expect(reading('dead-zone')).toHaveText('none');
  // Looking round began the game.
  await expect(dialog.locator('[data-hud]')).not.toHaveAttribute('data-phase', 'waiting');
});

test('the racing test reads a pad played back through the Gamepad API, whose left stick steers @games', async ({
  page
}, info) => {
  test.slow();
  await showDetails(page);
  // The left stick pushed right by the finest step, then half way, where the recording ends.
  const path = writeRecording(info, 'racing.jsonl', 'gamepad', [
    gamepadDualSense(),
    ...batches({
      a: [0.01, 0.5].map((x, i) => [4_000_000 + i * 500_000, Math.round(x * SCALE), 0, 0, 0, 0, 0])
    })
  ]);
  const dialog = await playGame(page, path, 'Racing', 'Racing test');
  // No motion is read through the Gamepad API, so the left stick steers, as the card says.
  await expect(dialog.locator('[data-source-note] p')).toHaveText(
    "Reading Sony DualSense through the Gamepad API. This controller's motion sensors are not read here, so the left stick steers."
  );
  await expect(dialog.locator('[data-action="steer"]')).toHaveText('Steer Left stick');
  await expect(dialog.locator('[data-steer]')).toHaveAttribute('data-steer', '-0.50', {
    timeout: 15_000
  });
  await expect(dialog.locator('[data-wheel]')).toHaveAttribute('data-wheel', '-45');
  await expect(dialog.locator('[data-reading="dead-zone"] .value')).toHaveText('none');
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
