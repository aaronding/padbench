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
      },
      setAxes(axes: [number, number, number, number]) {
        const pad = slots[0] as { axes: number[]; timestamp: number } | null;
        if (!pad) return;
        pad.axes = axes;
        pad.timestamp = performance.now();
      }
    });
  }, DUALSENSE);
}

test('polling rate tool page shows standby workbench, prompts to switch a Gamepad API pad to WebHID, and keeps the pad when moving to the full tester', async ({
  page
}) => {
  await fakeGamepad(page);
  await page.goto('/polling-rate-test');
  await expect(page).toHaveTitle('Controller Polling Rate Test – WebHID Hz & Jitter · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Controller Polling Rate Test');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByText('Waiting for controller')).toBeVisible();
  await expect(page.locator('[data-tool-page="polling"] [data-empty-pad]')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Common controller polling rates' })
  ).toBeVisible();

  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await expect(page.locator('[data-tool-page="polling"] [data-empty-pad]')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Switch this controller to WebHID' })
  ).toBeVisible();

  // Moving to the full tester via the top navigation keeps the connected controller intact.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Tester' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#stage [data-pad-name]')).toContainText('Sony DualSense');
});

test('stick drift tool page measures spring-back releases, simulates dead zone, keeps Polling rate 2nd in nav, and preserves the pad on navigation', async ({
  page
}) => {
  await fakeGamepad(page);
  await page.goto('/stick-drift-test');
  await expect(page).toHaveTitle('Stick Drift & Circularity Test – Dead Zone Checker · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Stick Drift & Circularity Test'
  );
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByText('Waiting for controller')).toBeVisible();
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toBeVisible();

  // Top navigation keeps Polling rate 2nd and Stick drift 3rd.
  const navLinks = page
    .getByRole('navigation', { name: 'Main navigation' })
    .locator('.tool-links a');
  await expect(navLinks).toHaveText(['Tester', 'Polling rate', 'Stick drift']);

  // Connect controller and simulate a push + spring-back release settling at 8% East on Left stick.
  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toHaveCount(0);

  await page.evaluate(() =>
    (window as unknown as { setAxes(a: [number, number, number, number]): void }).setAxes([
      1, 0, 0, 0
    ])
  );
  await page.waitForTimeout(80);
  await page.evaluate(() =>
    (window as unknown as { setAxes(a: [number, number, number, number]): void }).setAxes([
      0.08, 0, 0, 0
    ])
  );

  // Wait for RestTrace's 250ms still window + 150ms kept stretch to register the release.
  await expect(page.locator('[data-drift-value="left"]')).toContainText('8%', { timeout: 5_000 });
  await expect(page.locator('[data-drift-dir="left"]')).toHaveText('E');
  await expect(page.locator('[data-release-count]')).toContainText('1');
  await expect(page.locator('[data-recommended-dz]')).toHaveText('8%');

  // Lowering the left dead zone below 8% flags a false move.
  const leftSlider = page.getByRole('slider', { name: 'Left stick Dead zone' });
  await leftSlider.fill('5');
  await expect(page.locator('[data-false-moves]')).toContainText('L 5% (1/1)');

  // Applying recommended dead zone brings false moves back to 0/1.
  await page.getByRole('button', { name: 'Apply recommended' }).click();
  await expect(page.locator('[data-false-moves]')).toContainText('L 8% (0/1)');

  // Navigating to the full tester keeps the connected controller intact.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Tester' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#stage [data-pad-name]')).toContainText('Sony DualSense');
});
