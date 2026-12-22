import { expect, test } from '@playwright/test';

// A smoke test for the built site: the home page prerenders, loads and starts reading.
test('the home page says what padbench is, and asks for a controller', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Gamepad Tester – Controller, Drift & Polling Rate · PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Online Gamepad & Controller Tester'
  );
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByText('Waiting for controller')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What PadBench measures' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
});

test('every page names its own address on padbench.com as the canonical one', async ({ page }) => {
  for (const path of ['/', '/stick-drift-test', '/polling-rate-test', '/about', '/privacy']) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<link rel="canonical" href="https://padbench.com${path}"`);
  }
  // And on the running page as it moves to another, with the preview tags (see head.test.ts).
  await page.goto('/?from=a-link');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const canonical = page.locator('link[rel="canonical"]');
  const url = page.locator('meta[property="og:url"]');
  const title = page.locator('meta[property="og:title"]');
  await expect(canonical).toHaveAttribute('href', 'https://padbench.com/');
  await expect(url).toHaveAttribute('content', 'https://padbench.com/');
  await expect(title).toHaveAttribute(
    'content',
    'Gamepad Tester – Controller, Drift & Polling Rate · PadBench'
  );
  await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveTitle('About · PadBench');
  await expect(canonical).toHaveAttribute('href', 'https://padbench.com/about');
  await expect(url).toHaveAttribute('content', 'https://padbench.com/about');
  await expect(title).toHaveAttribute('content', 'About · PadBench');
  for (const tag of [canonical, url, title]) await expect(tag).toHaveCount(1);
});
