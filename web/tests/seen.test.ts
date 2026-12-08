import { expect, test, type Page } from '@playwright/test';

// For now, padbench.com tells itself of each kind of controller it sees (docs/plan.md, Privacy).
// The built site, served as padbench.com by routing that address to the test server, sends a pad
// faked through the Gamepad API as its kind, its source and how the page read it, with the host of
// the site that led to it, alone and once, and a headset the browser lists as a gamepad, which
// gets no tab, marked as one.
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

/** Serves the built site as padbench.com, and gives what it posts to /api/seen. */
async function asPadbench(page: Page, baseURL: string | undefined): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.route('https://padbench.com/**', async (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (pathname === '/api/seen') {
      sent.push({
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
  await expect(page.locator('article.controller h2')).toHaveText('DualSense Wireless Controller');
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
