import { expect, test } from '@playwright/test';

const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

// The mode follows the system until one is chosen in Settings, and a chosen one is on the page
// before its first paint, from static/mode.js.

/** Opens Settings, where the mode is chosen. */
async function settings(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  return page.getByRole('dialog', { name: 'Settings' });
}
test('the mode follows the system on Auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const dialog = await settings(page);
  await expect(dialog.getByRole('button', { name: 'Auto' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  const dark = await background(page);
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await background(page)).not.toBe(dark);
});

test('a chosen mode is kept, and applied before the page runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const light = await background(page);
  let dialog = await settings(page);
  await dialog.getByRole('button', { name: 'Dark' }).click();
  await expect(dialog.getByRole('button', { name: 'Dark' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  const dark = await background(page);
  // Escape closes Settings, as any dialog.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(dark).not.toBe(light);

  // With the page's own script blocked, only static/mode.js can have set it.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('dark');
  expect(await background(page)).toBe(dark);
  await page.unroute('**/_app/**/*.js');

  await page.reload();
  dialog = await settings(page);
  await dialog.getByRole('button', { name: 'Auto' }).click();
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  expect(await background(page)).toBe(light);
});

test('the top bar shows the logo and the name as the heading', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('PadBench');
  await expect(heading.locator('svg')).toHaveCount(2);
});
