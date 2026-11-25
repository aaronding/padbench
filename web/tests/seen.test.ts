import { expect, test, type Page } from '@playwright/test';

// For now, padbench.com tells itself of each kind of controller it sees (docs/plan.md, Privacy).
// The built site, served as padbench.com by routing that address to the test server, sends a pad
// faked through the Gamepad API as its kind, its source and how the page read it alone, once.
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

test('padbench.com sends the kind of pad it sees, its source and how it read it, and nothing else', async ({
  page,
  baseURL
}) => {
  const sent: { origin: string | null; type: string | null; body: unknown }[] = [];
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
    // Everything else is the built site, as the test server serves it.
    const response = await route.fetch({ url: new URL(pathname + search, baseURL).href });
    return route.fulfill({ response });
  });
  await fakePad(page);
  await page.goto('https://padbench.com/');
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
          named: 'source'
        }
      }
    ]);
});
