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

  // At 1024px tablet width, match /: main workbench on left (7/12), Left stick over Right stick
  // on right (5/12), and Each release | Snapback side by side (50/50) underneath.
  await page.setViewportSize({ width: 1024, height: 800 });
  const mainBox1024 = await page.locator('.main-card').boundingBox();
  const leftCard1024 = await page.locator('[data-stick-col="left"]').boundingBox();
  const rightCard1024 = await page.locator('[data-stick-col="right"]').boundingBox();
  const historyBox = await page.locator('.history-card').boundingBox();
  const snapbackBox = await page.locator('.snapback-card').boundingBox();
  expect(mainBox1024).not.toBeNull();
  expect(leftCard1024).not.toBeNull();
  expect(rightCard1024).not.toBeNull();
  expect(historyBox).not.toBeNull();
  expect(snapbackBox).not.toBeNull();
  expect(Math.abs(mainBox1024!.y - leftCard1024!.y)).toBeLessThan(4);
  expect(leftCard1024!.x).toBeGreaterThanOrEqual(mainBox1024!.x + mainBox1024!.width - 2);
  expect(rightCard1024!.y).toBeGreaterThanOrEqual(leftCard1024!.y + leftCard1024!.height - 2);
  expect(Math.abs(leftCard1024!.x - rightCard1024!.x)).toBeLessThan(4);
  expect(historyBox!.y).toBeGreaterThanOrEqual(mainBox1024!.y + mainBox1024!.height - 2);
  expect(Math.abs(historyBox!.y - snapbackBox!.y)).toBeLessThan(4);
  expect(snapbackBox!.x).toBeGreaterThanOrEqual(historyBox!.x + historyBox!.width - 2);
  // Copy summary and status pill stay on one line with the title at tablet width.
  const mainTitle1024 = await page.locator('.main-card .card-head h2').boundingBox();
  const copyBtn1024 = await page
    .locator('.main-card .card-head')
    .getByRole('button', { name: 'Copy summary' })
    .boundingBox();
  const statusPill1024 = await page.locator('.main-card [data-dz-status]').boundingBox();
  expect(mainTitle1024).not.toBeNull();
  expect(copyBtn1024).not.toBeNull();
  expect(statusPill1024).not.toBeNull();
  expect(Math.abs(copyBtn1024!.y - statusPill1024!.y)).toBeLessThan(4);
  expect(Math.abs(copyBtn1024!.y - mainTitle1024!.y)).toBeLessThan(8);

  // At 701px, the controller drawing sits at the top with both reticles side by side below it,
  // directly above the unified Dead zone / Offset per release panel.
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

  // At 1280px desktop, the main card occupies the left 50% beside the 2×2 right-side grid
  // (Left stick | Right stick over Each release | Snapback), matching /.
  await page.setViewportSize({ width: 1280, height: 800 });
  const mainDesktop = await page.locator('.main-card').boundingBox();
  const leftDesktop = await page.locator('[data-stick-col="left"]').boundingBox();
  const rightDesktop = await page.locator('[data-stick-col="right"]').boundingBox();
  const histDesktop = await page.locator('.history-card').boundingBox();
  const snapDesktop = await page.locator('.snapback-card').boundingBox();
  expect(mainDesktop).not.toBeNull();
  expect(leftDesktop).not.toBeNull();
  expect(rightDesktop).not.toBeNull();
  expect(histDesktop).not.toBeNull();
  expect(snapDesktop).not.toBeNull();
  expect(Math.abs(mainDesktop!.y - leftDesktop!.y)).toBeLessThan(4);
  expect(leftDesktop!.x).toBeGreaterThanOrEqual(mainDesktop!.x + mainDesktop!.width - 2);
  expect(Math.abs(leftDesktop!.y - rightDesktop!.y)).toBeLessThan(4);
  expect(rightDesktop!.x).toBeGreaterThanOrEqual(leftDesktop!.x + leftDesktop!.width - 2);
  expect(Math.abs(histDesktop!.y - snapDesktop!.y)).toBeLessThan(4);
  expect(snapDesktop!.x).toBeGreaterThanOrEqual(histDesktop!.x + histDesktop!.width - 2);

  // Connect controller with left stick already resting 8% east (0 releases).
  // Reserving the 36px diagnosis slot on standby prevents stick-card layout shift on connect.
  await page.evaluate(() =>
    (window as unknown as { connectPad(axes?: [number, number, number, number]): void }).connectPad(
      [0.08, 0, 0, 0]
    )
  );
  await expect(page.locator('[data-tool-page="drift"] [data-empty-pad]')).toHaveCount(0);
  await expect(page.locator('[data-drift-value="left"]')).toContainText('8%', { timeout: 5_000 });
  const leftAfterConnect = await page.locator('[data-stick-col="left"]').boundingBox();
  expect(leftAfterConnect).not.toBeNull();
  expect(Math.abs(leftAfterConnect!.height - leftDesktop!.height)).toBeLessThan(2);

  // Clicking the Apex 3% preset lowers both dead zones to 3% and flags the 8% resting stick as
  // past dead zone. Copy summary sits in the main card header beside the status pill.
  await expect(
    page.locator('.main-card .card-head').getByRole('button', { name: 'Copy summary' })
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

  // Left card fills down to its unified Dead zone panel without dead bottom whitespace, drops the
  // "Not showing up?" link, and keeps both stick heads equal height with no shift.
  const mainBox = await page.locator('.main-card').boundingBox();
  const dzPanelBox = await page.locator('.main-card .dz-panel').boundingBox();
  const leftHead = await page.locator('[data-stick-col="left"] .stick-head').boundingBox();
  const rightHead = await page.locator('[data-stick-col="right"] .stick-head').boundingBox();
  expect(mainBox).not.toBeNull();
  expect(dzPanelBox).not.toBeNull();
  expect(leftHead).not.toBeNull();
  expect(rightHead).not.toBeNull();
  expect(mainBox!.y + mainBox!.height - (dzPanelBox!.y + dzPanelBox!.height)).toBeLessThanOrEqual(
    24
  );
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

  // Inside the compact Dead zone panel, Recommended & presets sit to the right of the Offset per
  // release bars so the reticles stay larger than the bottom panel.
  const stripBox = await page.locator('.dz-panel .strip-section').boundingBox();
  const asideBox = await page.locator('.dz-panel .dz-aside').boundingBox();
  expect(stripBox).not.toBeNull();
  expect(asideBox).not.toBeNull();
  expect(asideBox!.x).toBeGreaterThanOrEqual(stripBox!.x + stripBox!.width - 2);

  // Both sticks share one unified center-zoom scale so L and R are directly comparable (here
  // 0.10 because Left has an 18% release). At rest the bottom slot shows diagnosis; deflecting
  // the left stick replaces that 36px slot with the slim ±1.0 Live X/Y sine wave while keeping
  // center zoom visible above it.
  await expect(page.locator('[data-zoom="left"]')).toHaveAttribute('data-zoom-scale', '0.10');
  await expect(page.locator('[data-zoom="right"]')).toHaveAttribute('data-zoom-scale', '0.10');
  await expect(page.locator('[data-smart-pane="right"]')).toHaveAttribute(
    'data-active-pane',
    'diag'
  );
  await page.evaluate(() =>
    (window as unknown as { setAxes(a: [number, number, number, number]): void }).setAxes([
      0.8, 0.4, 0, 0
    ])
  );
  const leftPane = page.locator('[data-smart-pane="left"]');
  await expect(leftPane).toHaveAttribute('data-active-pane', 'wave', { timeout: 5_000 });
  await expect(leftPane.locator('[data-wave="left"] .wave-line-x')).toBeVisible({
    timeout: 5_000
  });
  await expect(page.locator('[data-zoom="left"]')).toBeVisible();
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
