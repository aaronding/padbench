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
      connectPad(axes: [number, number, number, number] = [0, 0, 0, 0]) {
        const pad = {
          id,
          index: 0,
          connected: true,
          mapping: 'standard',
          timestamp: performance.now(),
          axes: [...axes],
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
  await expect(page).toHaveTitle('Stick Drift Test – Dead Zone & Centering Checker · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stick Drift Test');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByText('Waiting for controller')).toBeVisible();
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Test 32-sector circularity in the full tester/ })
  ).toHaveAttribute('href', '/');

  // Top navigation keeps Polling rate 2nd and Stick drift 3rd.
  const navLinks = page
    .getByRole('navigation', { name: 'Main navigation' })
    .locator('.tool-links a');
  await expect(navLinks).toHaveText(['Tester', 'Polling rate', 'Stick drift']);

  // At 1024px, Row 2 puts Live X/Y across the top with Each release and Snapback side by side below it.
  await page.setViewportSize({ width: 1024, height: 800 });
  const waveBox1024 = await page.locator('.wave-card').boundingBox();
  const historyBox = await page.locator('.history-card').boundingBox();
  const snapbackBox = await page.locator('.snapback-card').boundingBox();
  expect(waveBox1024).not.toBeNull();
  expect(historyBox).not.toBeNull();
  expect(snapbackBox).not.toBeNull();
  expect(Math.abs(historyBox!.y - snapbackBox!.y)).toBeLessThan(4);
  expect(snapbackBox!.x).toBeGreaterThanOrEqual(historyBox!.x + historyBox!.width - 2);
  expect(historyBox!.y).toBeGreaterThanOrEqual(waveBox1024!.y + waveBox1024!.height - 2);

  // At 701px, the controller drawing sits at the top with both reticles side by side below it,
  // directly above the Offset per release histogram.
  await page.setViewportSize({ width: 701, height: 900 });
  const leftReticle = await page.locator('[data-reticle="left"]').boundingBox();
  const rightReticle = await page.locator('[data-reticle="right"]').boundingBox();
  const centerPad = await page.locator('.center-pad').boundingBox();
  expect(leftReticle).not.toBeNull();
  expect(rightReticle).not.toBeNull();
  expect(centerPad).not.toBeNull();
  expect(Math.abs(leftReticle!.y - rightReticle!.y)).toBeLessThan(4);
  expect(rightReticle!.x).toBeGreaterThan(leftReticle!.x);
  expect(centerPad!.height).toBeGreaterThan(20);
  expect(centerPad!.y + centerPad!.height).toBeLessThanOrEqual(leftReticle!.y + 4);

  // At 1280px desktop, Workbench and Result sit side by side on Row 1, and Live X/Y, Each release,
  // and Snapback sit side by side on Row 2.
  await page.setViewportSize({ width: 1280, height: 800 });
  const mainDesktop = await page.locator('.main-card').boundingBox();
  const resultDesktop = await page.locator('.result-card').boundingBox();
  const waveDesktop = await page.locator('.wave-card').boundingBox();
  const histDesktop = await page.locator('.history-card').boundingBox();
  const snapDesktop = await page.locator('.snapback-card').boundingBox();
  expect(mainDesktop).not.toBeNull();
  expect(resultDesktop).not.toBeNull();
  expect(waveDesktop).not.toBeNull();
  expect(histDesktop).not.toBeNull();
  expect(snapDesktop).not.toBeNull();
  expect(Math.abs(mainDesktop!.y - resultDesktop!.y)).toBeLessThan(4);
  expect(resultDesktop!.x).toBeGreaterThanOrEqual(mainDesktop!.x + mainDesktop!.width - 2);
  expect(Math.abs(waveDesktop!.y - histDesktop!.y)).toBeLessThan(4);
  expect(Math.abs(histDesktop!.y - snapDesktop!.y)).toBeLessThan(4);

  // Connect controller with left stick already resting 8% east (0 releases).
  await page.evaluate(() =>
    (window as unknown as { connectPad(axes?: [number, number, number, number]): void }).connectPad(
      [0.08, 0, 0, 0]
    )
  );
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toHaveCount(0);
  await expect(page.locator('[data-drift-value="left"]')).toContainText('8%', { timeout: 5_000 });

  // Clicking the Apex 3% preset lowers both dead zones to 3% and flags the 8% resting stick as
  // past dead zone. Copy summary sits in the Result card header beside the status pill.
  await expect(
    page.locator('.result-card .card-head').getByRole('button', { name: 'Copy summary' })
  ).toBeVisible();
  await page.locator('[data-preset="apex"]').click();
  await expect(page.locator('[data-stick-col="left"]')).toContainText('Past dead zone');

  // Dead-zone adjustment lives solely on the draggable Offset per release histogram (no duplicate
  // sliders inside the stick panels). Lowering to 5% with zero releases must still warn.
  await expect(page.locator('[data-stick-col] input[type="range"]')).toHaveCount(0);
  const leftSlider = page.locator('[data-strip-row="left"] input[type="range"]');
  await leftSlider.fill('5');
  await expect(page.locator('[data-stick-col="left"]')).toContainText('Past dead zone');
  await expect(page.locator('[data-dz-status]')).toHaveAttribute('data-dz-status', 'warn');

  // Left card fills down to its bottom Offset-per-release strip without dead bottom whitespace,
  // drops the "Not showing up?" link, and keeps both stick heads equal height with no shift.
  const mainBox = await page.locator('.main-card').boundingBox();
  const stripBox = await page.locator('.main-card .strip-section').boundingBox();
  const leftHead = await page.locator('[data-stick-col="left"] .stick-head').boundingBox();
  const rightHead = await page.locator('[data-stick-col="right"] .stick-head').boundingBox();
  expect(mainBox).not.toBeNull();
  expect(stripBox).not.toBeNull();
  expect(leftHead).not.toBeNull();
  expect(rightHead).not.toBeNull();
  expect(mainBox!.y + mainBox!.height - (stripBox!.y + stripBox!.height)).toBeLessThanOrEqual(24);
  expect(Math.abs(leftHead!.height - rightHead!.height)).toBeLessThan(2);
  await expect(page.locator('.main-card .missing')).toHaveCount(0);

  const release = async (pushX: number, restX: number, expectedCount: string) => {
    await page.evaluate(
      (x) =>
        (window as unknown as { setAxes(a: [number, number, number, number]): void }).setAxes([
          x,
          0,
          0,
          0
        ]),
      pushX
    );
    await page.waitForTimeout(80);
    await page.evaluate(
      (x) =>
        (window as unknown as { setAxes(a: [number, number, number, number]): void }).setAxes([
          x,
          0,
          0,
          0
        ]),
      restX
    );
    await expect(page.locator('[data-release-count]')).toContainText(expectedCount, {
      timeout: 5_000
    });
  };

  // Three releases (18% E, 6% W, 2% E): governing 2nd-largest release is 6% W, not 6% paired with E,
  // and compass coverage records 2 tested directions (E & W). Each stick shows its own diagnosis,
  // staying in need_more until at least 4 distinct directions are tested.
  await release(1, 0.18, '1');
  await release(-1, -0.06, '2');
  await release(1, 0.02, '3');

  await expect(page.locator('[data-drift-value="left"]')).toContainText('6%');
  await expect(page.locator('[data-drift-dir="left"]')).toHaveText('W');
  await expect(page.locator('[data-dirs="left"]')).toHaveText('2/8');
  await expect(page.locator('[data-stick-col="left"] [data-diagnosis="left"]')).toHaveAttribute(
    'data-diagnosis-kind',
    'need_more'
  );
  await expect(page.locator('[data-stick-col="right"] [data-diagnosis="right"]')).toBeVisible();
  await expect(page.locator('[data-recommended-dz]')).toHaveText('6%');
  await expect(page.locator('[data-rec-marker="left"]')).toBeVisible();
  await expect(page.locator('[data-strip-row="left"] [data-strip-bin]')).toHaveCount(3);
  await expect(page.locator('[data-false-moves]')).toContainText('L 5% (2/3)');

  // Applying recommended dead zone updates the slider to 6% (leaving only the 18% outlier past it).
  await page.getByRole('button', { name: 'Apply recommended' }).click();
  await expect(page.locator('[data-false-moves]')).toContainText('L 6% (1/3)');

  // Raising dead zone to 18% clears all false moves and brings the guide status to OK.
  await leftSlider.fill('18');
  await expect(page.locator('[data-false-moves]')).toContainText('L 18% (0/3)');
  await expect(page.locator('[data-dz-status]')).toHaveAttribute('data-dz-status', 'ok');

  // Standalone Live X/Y oscilloscope card sits in Row 2 at ±1.0 scale and toggles to ±0.25 zoom.
  await expect(page.locator('[data-wave-card] [data-wave="left"] .wave-line-x')).toBeVisible({
    timeout: 5_000
  });
  await expect(page.locator('[data-wave-stage] [data-wave-scale="full"]')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.locator('[data-wave-stage] [data-wave-scale="zoom"]').click();
  await expect(page.locator('[data-wave-stage] [data-wave-scale="zoom"]')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('[data-snapback-card]')).toBeVisible();
  await expect(page.locator('[data-snapback-status]')).toHaveAttribute(
    'data-snapback-status',
    'ok'
  );

  // Navigating to the full tester keeps the connected controller intact and exposes the Sticks
  // card's "Full test →" link back to /stick-drift-test.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Tester' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#stage [data-pad-name]')).toContainText('Sony DualSense');
  await expect(page.locator('#stage [data-tile="sticks"] a.full-test')).toHaveAttribute(
    'href',
    '/stick-drift-test'
  );
});
