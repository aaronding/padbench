import { expect, test, type Page } from '@playwright/test';

// For now, padbench.com tells itself of each kind of controller it sees (docs/plan.md, Privacy).
// The built site, served as padbench.com by routing that address to the test server, sends a pad
// faked through the Gamepad API as its kind, its source and how the page read it, with the host of
// the site that led to it, alone and once, and a headset the browser lists as a gamepad, which
// gets no tab, marked as one. A pad the browser only numbers goes once what could name it has
// loaded, as it is named then.
// Served from anywhere else, as every other test serves it, it sends nothing, which the privacy
// test holds it to.

/** A DualSense through the Gamepad API, as Chrome lists it, which `reveal()` connects. */
async function fakePad(page: Page): Promise<void> {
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
    Object.assign(window, {
      reveal() {
        connected = true;
        pad.timestamp = performance.now();
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    });
  });
}

type Sent = { origin: string | null; type: string | null; body: unknown };

/** Serves the built site as padbench.com, and gives what it posts to /api/seen and /api/checks. */
async function asPadbench(
  page: Page,
  baseURL: string | undefined,
  checks: Sent[] = []
): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.route('https://padbench.com/**', async (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (pathname === '/api/seen' || pathname === '/api/checks') {
      const target = pathname === '/api/checks' ? checks : sent;
      target.push({
        origin: await request.headerValue('origin'),
        type: await request.headerValue('content-type'),
        body: request.postDataJSON()
      });
      return route.fulfill({ status: 204 });
    }
    // Everything else is the built site, as the test server serves it. A file still on its way
    // when the page moves on or the test ends has its response thrown away, which is no failure.
    try {
      const response = await route.fetch({ url: new URL(pathname + search, baseURL).href });
      await route.fulfill({ response });
    } catch {
      // Nothing is waiting for it any more.
    }
  });
  return sent;
}

test('padbench.com sends the kind of pad it sees, its source, how it read it and the site that led to it, and nothing else', async ({
  page,
  baseURL
}) => {
  const sent = await asPadbench(page, baseURL);
  await fakePad(page);
  // Followed from a search, of which only the site's host goes.
  await page.goto('https://padbench.com/', { referer: 'https://cn.bing.com/search?q=gamepad' });
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  expect(sent).toEqual([]);

  await page.evaluate(() => (window as unknown as { reveal(): void }).reveal());
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
  await expect
    .poll(() => sent)
    .toEqual([
      {
        origin: 'https://padbench.com',
        type: 'application/json',
        body: {
          source: 'gamepad',
          ids: '054c:0ce6',
          name: 'DualSense Wireless Controller',
          xinput: false,
          mapping: 'standard',
          buttons: 17,
          axes: 4,
          named: 'source',
          referrer: 'cn.bing.com'
        }
      }
    ]);
});

test('padbench.com uploads a standard check result automatically when the check ends', async ({
  page,
  baseURL
}) => {
  const checks: Sent[] = [];
  await asPadbench(page, baseURL, checks);
  await page.addInitScript(() => {
    localStorage.setItem('padbench.details', '1');
    const button = (down: boolean) => ({ pressed: down, touched: down, value: down ? 1 : 0 });
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => button(false))
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [pad, null, null, null]
    });
    Object.assign(window, {
      press(index: number, down: boolean) {
        pad.buttons[index] = button(down);
        pad.timestamp = performance.now();
      }
    });
  });
  const press = (index: number, down: boolean) =>
    page.evaluate(
      ([i, d]) => (window as unknown as { press(i: number, d: boolean): void }).press(i, d),
      [index, down] as const
    );

  await page.goto('https://padbench.com/');
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await page
    .locator('article.controller [data-send]')
    .getByRole('button', { name: 'Check every control' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Check every control' });
  await expect(dialog).toContainText('sent to padbench.com automatically');
  await dialog.getByRole('button', { name: 'Start' }).click();
  await press(0, true);
  await expect(dialog.locator('[data-asked]')).not.toHaveAttribute('data-asked', 'south');
  await press(0, false);
  await dialog.getByRole('button', { name: 'Skip' }).click();
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await expect(dialog.locator('[data-check-upload="sent"]')).toHaveText(
    'Result sent to padbench.com.'
  );
  await expect(dialog.getByRole('button', { name: 'Save the recording' })).toBeVisible();

  await expect.poll(() => checks).toHaveLength(1);
  expect(checks[0]).toMatchObject({
    origin: 'https://padbench.com',
    type: 'application/json',
    body: {
      source: 'gamepad',
      ids: '054c:0ce6',
      name: 'DualSense Wireless Controller',
      xinput: false,
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      named: 'source',
      kind: 'check',
      done: 1,
      skipped: ['east'],
      absent: [],
      details: expect.stringContaining('Check of every control: 1 of')
    }
  });
});

test('padbench.com sends a headset the browser lists as a gamepad, marked as one, once', async ({
  page,
  baseURL
}) => {
  const sent = await asPadbench(page, baseURL);
  // As Chrome on Windows lists one, for its volume and mute keys.
  await page.addInitScript(() => {
    const headset = {
      id: 'HyperX Cloud III Wireless (Vendor: 03f0 Product: 05b7)',
      index: 0,
      connected: true,
      mapping: '',
      timestamp: 0,
      axes: [],
      buttons: Array.from({ length: 7 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [headset, null, null, null]
    });
  });
  await page.goto('https://padbench.com/', { referer: 'https://cn.bing.com/search?q=gamepad' });
  await expect(page.locator('[data-notice="other"]')).toBeVisible();
  const headset = {
    origin: 'https://padbench.com',
    type: 'application/json',
    body: {
      source: 'gamepad',
      ids: '03f0:05b7',
      name: 'HyperX Cloud III Wireless',
      xinput: false,
      mapping: '',
      buttons: 7,
      axes: 0,
      named: 'headset',
      referrer: 'cn.bing.com'
    }
  };
  await expect.poll(() => sent).toEqual([headset]);
  // Found again by every look, twice a second, and sent no more; nor does hiding its notice
  // send it again.
  await page.locator('[data-notice="other"]').getByRole('button', { name: 'Not now' }).click();
  await page.waitForTimeout(1200);
  expect(sent).toEqual([headset]);
});

/** A pad the browser gives no standard layout, there as the page loads, before the models and the
 * later parts. */
async function numberedPad(page: Page, id: string): Promise<void> {
  await page.addInitScript((id) => {
    const pad = {
      id,
      index: 0,
      connected: true,
      mapping: '',
      timestamp: 1,
      axes: Array.from({ length: 10 }, () => 0),
      buttons: Array.from({ length: 20 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [pad, null, null, null]
    });
  }, id);
}

test.describe('in Chrome on Linux', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
  });

  // Which numbers a pad the system's own way, so no mapping of SDL's nor a guess names it.
  test('padbench.com sends a pad nothing names as numbered, once all that could name it has loaded', async ({
    page,
    baseURL
  }) => {
    const sent = await asPadbench(page, baseURL);
    await numberedPad(page, 'Some Pad (Vendor: 1234 Product: abcd)');
    await page.goto('https://padbench.com/');
    await expect
      .poll(() => sent.map(({ body }) => (body as { named: unknown }).named))
      .toEqual(['none']);
  });
  // Where a player's check of every control maps an unnamed pad, the check result and its map go
  // to /api/checks automatically, in the browser's own numbering on Linux.
  test("padbench.com uploads the check result and map a player's check makes of a pad nothing names", async ({
    page,
    baseURL
  }) => {
    const checks: Sent[] = [];
    const sent = await asPadbench(page, baseURL, checks);
    await page.addInitScript(() => {
      const button = (down: boolean) => ({ pressed: down, touched: down, value: down ? 1 : 0 });
      const pad = {
        id: 'Some Pad (Vendor: 1234 Product: abcd)',
        index: 0,
        connected: true,
        mapping: '',
        timestamp: 1,
        axes: Array.from({ length: 10 }, () => 0),
        buttons: Array.from({ length: 20 }, () => button(false))
      };
      Object.defineProperty(Navigator.prototype, 'getGamepads', {
        configurable: true,
        value: () => [pad, null, null, null]
      });
      Object.assign(window, {
        press(index: number, down: boolean) {
          pad.buttons[index] = button(down);
          pad.timestamp = performance.now();
        }
      });
    });
    const press = (index: number, down: boolean) =>
      page.evaluate(
        ([index, down]) =>
          (window as unknown as { press(i: number, d: boolean): void }).press(index, down),
        [index, down] as const
      );
    await page.goto('https://padbench.com/');
    await expect
      .poll(() => sent.map(({ body }) => (body as { named: unknown }).named))
      .toEqual(['none']);

    await page
      .locator('[data-notice="unnamed"]')
      .getByRole('button', { name: 'Name them by checking every control' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Check every control' });
    await dialog.getByRole('button', { name: 'Start' }).click();
    const asked = dialog.locator('[data-asked]');
    let step = await asked.getAttribute('data-asked');
    while (step?.startsWith('push_') || step?.startsWith('roll_')) {
      await dialog.getByRole('button', { name: 'Skip' }).click();
      await expect(asked).not.toHaveAttribute('data-asked', step);
      step = await asked.getAttribute('data-asked');
    }
    await press(3, true);
    await expect(asked).not.toHaveAttribute('data-asked', step!);
    await press(3, false);
    await dialog.getByRole('button', { name: 'Stop' }).click();
    await expect(dialog.locator('[data-check-named]')).toBeVisible();
    await expect(dialog.locator('[data-check-upload="sent"]')).toHaveText(
      'Result sent to padbench.com.'
    );
    await expect.poll(() => checks).toHaveLength(1);
    expect(checks[0].body).toMatchObject({
      source: 'gamepad',
      ids: '1234:abcd',
      name: 'Some Pad',
      xinput: false,
      mapping: '',
      buttons: 20,
      axes: 10,
      named: 'capture',
      kind: 'map',
      done: 1,
      map: { map: { [step!]: 'button3' } },
      numbering: null,
      details: expect.stringContaining('Map from the check:')
    });
  });
  // Help has no tester, so nothing loads there that would name the pad, and nothing is waited for.
  test('padbench.com sends a pad nothing names from Help, where no tester loads what could name it', async ({
    page,
    baseURL
  }) => {
    const sent = await asPadbench(page, baseURL);
    await numberedPad(page, 'Some Pad (Vendor: 1234 Product: abcd)');
    await page.goto('https://padbench.com/help');
    await expect
      .poll(() => sent.map(({ body }) => (body as { named: unknown }).named))
      .toEqual(['none']);
  });
});

test.describe('in Chrome on Windows', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
  });

  test('padbench.com sends a pad SDL_GameControllerDB names once, as named, though it was there before the mapping loaded', async ({
    page,
    baseURL
  }) => {
    const sent = await asPadbench(page, baseURL);
    // A Flydigi dongle, which models.json has only SDL's mapping for.
    await numberedPad(page, 'Flydigi VADER4 (Vendor: 04b4 Product: 2412)');
    await page.goto('https://padbench.com/');
    await expect
      .poll(() => sent.map(({ body }) => body))
      .toEqual([
        {
          source: 'gamepad',
          ids: '04b4:2412',
          name: 'Flydigi VADER4',
          xinput: false,
          mapping: '',
          buttons: 20,
          axes: 10,
          named: 'sdl',
          referrer: null
        }
      ]);
    await page.waitForTimeout(600);
    expect(sent).toHaveLength(1);
  });
});

test.describe('in a Chinese browser', () => {
  test.use({ locale: 'zh-CN' });

  test('padbench.com still sends the site that led to it from the page its language takes it to', async ({
    page,
    baseURL
  }) => {
    const sent = await asPadbench(page, baseURL);
    await fakePad(page);
    await page.goto('https://padbench.com/', { referer: 'https://cn.bing.com/search?q=gamepad' });
    await expect(page).toHaveURL('https://padbench.com/zh-Hans');
    await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
    // The page gone to knows no site but padbench: its referrer is padbench's own here, and none
    // on padbench.com, whose pages send each other none.
    expect(await page.evaluate(() => document.referrer)).not.toContain('bing');

    await page.evaluate(() => (window as unknown as { reveal(): void }).reveal());
    await expect
      .poll(() => sent.map(({ body }) => (body as { referrer: unknown }).referrer))
      .toEqual(['cn.bing.com']);
  });
});
