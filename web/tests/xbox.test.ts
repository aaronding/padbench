import { expect, test, type Page } from '@playwright/test';

// The Xbox pads drawn as themselves (docs/plan.md, Controller drawings) through the Gamepad API,
// where a browser gives their ids: no Layout, their triggers filling as they are pulled, and the
// Elite's paddles drawn; and, where the browser gives no ids, as Chrome on Windows gives none for
// any XInput pad, a pad with Xbox labels.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1. */
  pull(index: number, value: number): void;
}
type Fakes = { fakePads: FakePads };

/** Each pad, as Chrome on a Mac names it. */
const PADS = {
  'xbox-one': 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02ea)',
  'xbox-series': 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  'xbox-elite-2': 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b22)'
};

/** Fakes the Gamepad API in the page, with four slots of standard pads with 17 buttons. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    (window as unknown as Fakes).fakePads = {
      connect(slot, id) {
        const pad = {
          id,
          index: slot,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        };
        slots[slot] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      pull(index, value) {
        const pad = slots[0] as { buttons: unknown[]; timestamp: number };
        pad.buttons[index] = { pressed: value > 0.5, touched: value > 0, value };
        pad.timestamp = performance.now();
      }
    };
  });
}

/** Opens the tester, and plugs in a pad once the page reads pads and knows the models. */
async function connect(page: Page, id: string): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(0, id), id);
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
}

const drawing = (page: Page) => page.locator('#stage .pad-drawing');

for (const [skin, id] of Object.entries(PADS)) {
  test(`the ${skin} is drawn as itself, with no Layout, its triggers filling as they are pulled`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await fakeGamepads(page);
    await connect(page, id);
    await expect(drawing(page)).toHaveAttribute('data-skin', skin);
    await expect(
      page.locator('#stage .pad-tools').getByRole('button', { name: 'Layout', exact: true })
    ).toHaveCount(0);
    // RT, pulled a quarter, fills a quarter of the way, and all the way, all of it.
    const rt = drawing(page).locator('[data-control="right_trigger"]');
    await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(7, 0.25));
    await expect(rt.locator('.rise')).toHaveAttribute('style', /--value: 0\.25/);
    await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(7, 1));
    await expect(rt.locator('.rise')).toHaveAttribute('style', /--value: 1\b/);
    await expect(rt).toHaveClass(/pressed/);
    // Only an Elite has paddles.
    await expect(drawing(page).locator('[data-control$="_paddle1"]')).toHaveCount(
      skin === 'xbox-elite-2' ? 2 : 0
    );
  });
}

test('an Xbox pad with no ids, as Chrome on Windows names every XInput pad, is drawn as a pad with Xbox labels', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)');
  await expect(drawing(page)).not.toHaveAttribute('data-skin');
  await expect(
    page.locator('#stage .pad-tools').getByRole('button', { name: 'Layout', exact: true })
  ).toHaveCount(1);
});

test('on a Mac, an Xbox One controller says under its source why WebHID cannot list it', async ({
  page,
  context
}) => {
  await page.addInitScript(() => {
    const agent =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
    Object.defineProperty(navigator, 'userAgent', { get: () => agent });
  });
  await fakeGamepads(page);
  await connect(page, PADS['xbox-one']);
  const note = page.locator('article.controller [data-source-issue]');
  await expect(note).toContainText("so WebHID can't list it");
  await expect(note.getByRole('link', { name: 'Known issues, in Help' })).toHaveAttribute(
    'href',
    '/help/known-issues#microsoft-xbox-one-controller'
  );

  // On Windows, where WebHID reads it through the device Windows makes for it, nothing is said.
  const windows = await context.newPage();
  await fakeGamepads(windows);
  await connect(windows, PADS['xbox-one']);
  await expect(windows.locator('article.controller [data-source]')).toBeVisible();
  await expect(windows.locator('article.controller [data-source-issue]')).toHaveCount(0);
});
