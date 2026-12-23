import { expect, test, type Page } from '@playwright/test';

// The Steam Controller drawn as itself (docs/plan.md, Controller drawings) through the Gamepad API,
// where a browser gives its ids: no Layout, its triggers filling as they are pulled, and its back
// buttons and trackpads drawn with the words it prints, which the browser cannot report.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1. */
  pull(index: number, value: number): void;
}
type Fakes = { fakePads: FakePads };

/** It over USB, as Chrome on a Mac names it. */
const STEAM = 'Steam Controller (STANDARD GAMEPAD Vendor: 28de Product: 1302)';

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

const drawing = (page: Page) => page.locator('#stage .pad-drawing');

test('the Steam Controller is drawn as itself, with no Layout, its triggers filling as they are pulled', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(0, id), STEAM);
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'steam-controller');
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
  // The back buttons as it prints them, and both trackpads, though the browser reports none of
  // them, which the details say.
  for (const label of ['L4', 'L5', 'R4', 'R5']) {
    await expect(drawing(page).getByText(label, { exact: true })).toHaveCount(1);
  }
  await expect(
    drawing(page).locator('[data-control="touchpad"], [data-control="misc2"]')
  ).toHaveCount(2);
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await expect(
    page.getByText(/cannot report Quick Access, Left trackpad, Right trackpad/)
  ).toBeVisible();
});
