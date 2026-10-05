import { inflateSync } from 'node:zlib';
import { expect, test, type Locator, type Page } from '@playwright/test';

// The first-person shooter test (docs/plan.md, The first-person shooter test), opened from Tests
// for a pad with both sticks, faked through the Gamepad API: its arena drawn in 3D, which turns as
// the right stick does, the game played by the triggers, and beside it what the right stick and the
// triggers report.

interface FakePad {
  connect(): void;
  /** Moves an axis, from -1 to 1, up negative. */
  tilt(index: number, value: number): void;
  /** Pulls a trigger's button, from 0 to 1. */
  pull(index: number, value: number): void;
}

type Fakes = { fakePad: FakePad };

/** Fakes the Gamepad API in the page, with a DualSense to plug in: four axes, the sticks, and
 * seventeen buttons, its triggers 6 and 7, as Chrome gives one. */
async function fakeGamepad(page: Page): Promise<void> {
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
    (window as unknown as Fakes).fakePad = {
      connect() {
        connected = true;
        // GamepadEvent needs a real Gamepad, so the event is a plain one carrying the fake.
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      tilt(index, value) {
        pad.axes[index] = value;
        pad.timestamp = performance.now();
      },
      // Chrome reports a trigger as pressed past its own threshold, which the page ignores.
      pull(index, value) {
        pad.buttons[index] = { pressed: value > 0.1, touched: value > 0, value };
        pad.timestamp = performance.now();
      }
    };
  });
}

/** Moves the pad through `moves` in turn, each held for `frames` frames, so the page reads every
 * one of them. */
async function play(
  page: Page,
  moves: [kind: 'tilt' | 'pull', index: number, value: number][],
  frames = 2
): Promise<void> {
  await page.evaluate(
    async ([moves, frames]) => {
      const pad = (window as unknown as Fakes).fakePad;
      for (const [kind, index, value] of moves) {
        pad[kind](index, value);
        for (let k = 0; k < frames; k++) await new Promise((done) => requestAnimationFrame(done));
      }
    },
    [moves, frames] as const
  );
}

/** An image's pixels, four bytes each, from a PNG of 8-bit RGB or RGBA, as screenshots are. */
interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function decode(png: Buffer): Image {
  let width = 0;
  let height = 0;
  let channels = 4;
  const compressed: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const kind = png.toString('ascii', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : 3;
    } else if (kind === 'IDAT') {
      compressed.push(data);
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(compressed));
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let line = new Uint8Array(stride);
  let above = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let x = 0; x < stride; x++) {
      const v = raw[start + 1 + x];
      const a = x >= channels ? line[x - channels] : 0;
      const b = above[x];
      const c = x >= channels ? above[x - channels] : 0;
      line[x] = v + unfilter(filter, a, b, c);
    }
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 3; k++) rgba[(y * width + x) * 4 + k] = line[x * channels + k];
      rgba[(y * width + x) * 4 + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    [line, above] = [above, line];
  }
  return { width, height, rgba };
}

/** What PNG's filter `filter` added to a byte, from the bytes to its left, above, and above
 * left. */
function unfilter(filter: number, a: number, b: number, c: number): number {
  switch (filter) {
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    default:
      return 0;
  }
}

/** The view as it is drawn now. */
async function shot(view: Locator): Promise<Image> {
  return decode(await view.screenshot());
}

/** How many colours an image holds, each channel to 5 bits. */
function colours(image: Image): number {
  const seen = new Set<number>();
  for (let i = 0; i < image.rgba.length; i += 4) {
    seen.add(
      ((image.rgba[i] >> 3) << 10) | ((image.rgba[i + 1] >> 3) << 5) | (image.rgba[i + 2] >> 3)
    );
  }
  return seen.size;
}

/** The share of two images' pixels that differ plainly. */
function changed(a: Image, b: Image): number {
  let count = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    const d =
      Math.abs(a.rgba[i] - b.rgba[i]) +
      Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) +
      Math.abs(a.rgba[i + 2] - b.rgba[i + 2]);
    if (d > 48) count++;
  }
  return count / (a.rgba.length / 4);
}

/** The average colour of a row of the image, as [r, g, b]. */
function row(image: Image, y: number): [number, number, number] {
  const sum = [0, 0, 0];
  for (let x = 0; x < image.width; x++) {
    for (let k = 0; k < 3; k++) sum[k] += image.rgba[(y * image.width + x) * 4 + k];
  }
  return [sum[0] / image.width, sum[1] / image.width, sum[2] / image.width];
}

test('the first-person shooter test draws its arena, turns with the right stick, and reads the pad', async ({
  page
}) => {
  // Drawn in software where there is no GPU, the view takes a few frames a second, and this test
  // waits on dozens of them, so it has three times the usual time.
  test.slow();
  await fakeGamepad(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();

  await page.getByRole('button', { name: 'Tests', exact: true }).click();
  await page.getByRole('button', { name: 'First-person shooter: bots in an arena' }).click();
  const dialog = page.getByRole('dialog', { name: 'First-person shooter test' });
  await expect(dialog).toBeVisible();
  const view = dialog.locator('[data-view]');
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(view).toBeVisible();
  await expect(dialog.locator('[data-no-webgl]')).toHaveCount(0);
  await expect(dialog.locator('[data-message]')).toHaveText('Move or look to begin');
  // The controls, by the pad's own labels.
  await expect(dialog.locator('[data-action="fire"]')).toHaveText('Fire R2');
  await expect(dialog.locator('[data-action="aim"]')).toHaveText('Aim down sights L2');
  await expect(view.getByRole('button', { name: 'Fullscreen' })).toBeVisible();
  await expect(reading('dead-zone')).toHaveText('Not yet');

  // It draws the arena: a sky over it, and in many colours.
  await expect.poll(async () => colours(await shot(view)), { timeout: 15_000 }).toBeGreaterThan(60);
  const before = await shot(view);
  const [r, g, b] = row(before, 2);
  expect(b).toBeGreaterThan(r);
  expect(b).toBeGreaterThan(g - 10);

  // The right stick turns the view, from the finest push it reports to its edge.
  await play(page, [
    ['tilt', 2, 0.01],
    ['tilt', 2, 0.02],
    ['tilt', 2, 0.5],
    ['tilt', 2, 1]
  ]);
  await play(page, [['tilt', 2, 1]], 20);
  await play(page, [['tilt', 2, 0]]);
  expect(changed(before, await shot(view))).toBeGreaterThan(0.2);
  // Looking round began the game.
  await expect(dialog.locator('[data-hud]')).not.toHaveAttribute('data-phase', 'waiting');
  await expect(reading('dead-zone')).toHaveText('none');
  await expect(reading('reach')).toHaveText('100%');
  await expect(reading('step')).toHaveText('1% · 201 levels');

  // R2 fires, read as padbench counts a trigger pressed; pulled and let go slowly, it reads from
  // rest and back, so it has no press or release point of its own.
  const rounds = dialog.locator('[data-rounds] .count');
  await expect(rounds).toHaveText('30');
  await play(page, [
    ['pull', 7, 0.02],
    ['pull', 7, 0.05],
    ['pull', 7, 0.5],
    ['pull', 7, 1]
  ]);
  await play(page, [['pull', 7, 1]], 12);
  await play(page, [
    ['pull', 7, 0.5],
    ['pull', 7, 0.03],
    ['pull', 7, 0]
  ]);
  await expect.poll(async () => Number(await rounds.textContent())).toBeLessThan(30);

  // L2 jumps from rest to a third of its pull, and drops back from there: its points show it.
  await play(page, [
    ['pull', 6, 0.3],
    ['pull', 6, 0.31],
    ['pull', 6, 1],
    ['pull', 6, 0.31],
    ['pull', 6, 0.3],
    ['pull', 6, 0]
  ]);
  await expect(reading('press')).toHaveText('L2 30% · R2 none');
  await expect(reading('release')).toHaveText('L2 30% · R2 none');
  await expect(dialog).toContainText('a quick pull or let-go of a trigger can pass where it');

  // Closed, the view goes, and with it the game's drawing.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-view]')).toHaveCount(0);
});

test('where WebGL cannot draw, the first-person shooter test says so, and still reads the pad', async ({
  page
}) => {
  // A browser with WebGL turned off gives a canvas no 3D context.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind.includes('webgl') ? null : getContext.call(this, kind, ...rest);
    } as typeof getContext;
  });
  await fakeGamepad(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.getByRole('button', { name: 'Tests', exact: true }).click();
  await page.getByRole('button', { name: 'First-person shooter: bots in an arena' }).click();
  const dialog = page.getByRole('dialog', { name: 'First-person shooter test' });
  await expect(dialog.locator('[data-no-webgl]')).toHaveText(
    'This browser cannot draw in 3D here, so the game cannot show. The readings still read the controller.'
  );
  await expect(dialog.getByRole('button', { name: 'Fullscreen' })).toHaveCount(0);

  await play(page, [
    ['tilt', 2, 0.01],
    ['tilt', 2, 0.02],
    ['tilt', 2, 1],
    ['tilt', 2, 0]
  ]);
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('dead-zone')).toHaveText('none');
  await expect(reading('reach')).toHaveText('100%');
  // Nothing went to the notice that says something went wrong.
  await expect(
    page.getByRole('alert').filter({ hasText: 'Something went wrong in PadBench.' })
  ).toHaveCount(0);
});

test('the first-person shooter test keeps its look settings in this browser once changed', async ({
  page
}) => {
  await fakeGamepad(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  const open = async () => {
    await page.getByRole('button', { name: 'Tests', exact: true }).click();
    await page.getByRole('button', { name: 'First-person shooter: bots in an arena' }).click();
  };
  await open();
  const dialog = page.getByRole('dialog', { name: 'First-person shooter test' });
  const settings = dialog.locator('[data-look-settings]');
  await expect(settings.getByRole('button', { name: 'Linear' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  // Gyro aim needs motion sensors, which the Gamepad API does not read.
  await expect(settings.getByRole('button', { name: 'Always' })).toBeDisabled();
  await expect(settings.getByRole('button', { name: 'Defaults' })).toBeDisabled();

  await settings.getByRole('button', { name: 'Dynamic' }).click();
  await settings.getByRole('slider', { name: 'Look sensitivity' }).evaluate((input) => {
    (input as HTMLInputElement).value = '8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(settings.locator('output')).toHaveText('8');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('padbench.shooter') ?? 'null'))
  ).toEqual({ sensitivity: 8, curve: 'dynamic', gyro: 'off' });

  await page.reload();
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await open();
  await expect(settings.getByRole('button', { name: 'Dynamic' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(settings.locator('output')).toHaveText('8');
  await settings.getByRole('button', { name: 'Defaults' }).click();
  await expect(settings.locator('output')).toHaveText('5');
  expect(await page.evaluate(() => localStorage.getItem('padbench.shooter'))).toBeNull();
});
