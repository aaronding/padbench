import { expect, test, type Page } from '@playwright/test';

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

async function fakeGamepad(page: Page): Promise<void> {
  await page.addInitScript((id) => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    Object.assign(window, {
      connectPad() {
        const pad = {
          id,
          index: 0,
          connected: true,
          mapping: 'standard',
          timestamp: performance.now(),
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        };
        slots[0] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    });
  }, DUALSENSE);
}

test('stick drift tool page shows standby plots, measures live sticks, and keeps the pad when moving to the full tester', async ({
  page
}) => {
  await fakeGamepad(page);
  await page.goto('/stick-drift-test');
  await expect(page).toHaveTitle('Stick Drift & Circularity Test – Dead Zone Checker · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Stick Drift & Circularity Test'
  );
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'How to test stick drift accurately' })
  ).toBeVisible();

  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toHaveCount(0);
  await expect(page.locator('[data-tile="sticks"]')).toBeVisible();

  // Moving to the full tester keeps the connected controller without resetting it.
  await page.getByRole('link', { name: /Open full tester/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#stage [data-pad-name]')).toContainText('Sony DualSense');
});

test('polling rate tool page shows standby histogram and prompts to switch a Gamepad API pad to WebHID', async ({
  page
}) => {
  await fakeGamepad(page);
  await page.goto('/polling-rate-test');
  await expect(page).toHaveTitle('Controller Polling Rate Test – WebHID Hz & Jitter · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Controller Polling Rate Test');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('[data-tool-page="polling"] [data-empty-pad]')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Common controller polling rates' })
  ).toBeVisible();

  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await expect(page.locator('[data-tool-page="polling"] [data-empty-pad]')).toHaveCount(0);
  await expect(page.getByText(/cannot measure your controller's true polling rate/i)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Switch this controller to WebHID' })
  ).toBeVisible();
});
