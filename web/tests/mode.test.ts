import { expect, test } from '@playwright/test';

const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

// The mode follows the system until one is chosen in the bottom bar, and a chosen one is on the
// page before its first paint, from static/mode.js.

/** The mode's buttons, in the bottom bar. */
function modes(page: import('@playwright/test').Page) {
  return page.getByRole('contentinfo').getByRole('group', { name: 'Mode' });
}
test('the mode follows the system on Auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(modes(page).getByRole('button', { name: 'Auto' })).toHaveAttribute(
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
  // The buttons do nothing until the page has run, as the status bar says.
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const light = await background(page);
  await modes(page).getByRole('button', { name: 'Dark' }).click();
  await expect(modes(page).getByRole('button', { name: 'Dark' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  const dark = await background(page);
  expect(dark).not.toBe(light);

  // With the page's own script blocked, only static/mode.js can have set it.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('dark');
  expect(await background(page)).toBe(dark);
  await page.unroute('**/_app/**/*.js');

  await page.reload();
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await modes(page).getByRole('button', { name: 'Auto' }).click();
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  expect(await background(page)).toBe(light);
});

test("the mode and High contrast chosen in one page reach padbench's others open beside it", async ({
  page,
  context
}) => {
  // The tester and Help side by side, as Help opens on the website, in a tab of its own, and in
  // the app, in a window of its own.
  await page.goto('/');
  const help = await context.newPage();
  await help.goto('/help');
  // Each page once it has run, so that its buttons work and its own picker follows the other's
  // choice. Help's pages have no status bar to say when, but SvelteKit adds its announcer then.
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(help.locator('#svelte-announcer')).toBeAttached();
  const helpBar = help.getByRole('banner');
  await modes(page).getByRole('button', { name: 'Dark' }).click();
  await expect(help.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(
    helpBar.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Dark' })
  ).toHaveAttribute('aria-pressed', 'true');
  await helpBar.getByRole('button', { name: 'High contrast' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'contrast');
  await expect(
    page.getByRole('contentinfo').getByRole('button', { name: 'High contrast' })
  ).toHaveAttribute('aria-pressed', 'true');
  // Back to Auto and the Default skin, each page follows the system again.
  await modes(page).getByRole('button', { name: 'Auto' }).click();
  await helpBar.getByRole('button', { name: 'High contrast' }).click();
  await expect(help.locator('html')).not.toHaveAttribute('data-mode');
  await expect(page.locator('html')).not.toHaveAttribute('data-skin');
  await expect(
    helpBar.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Auto' })
  ).toHaveAttribute('aria-pressed', 'true');
});

test('the top bar shows the logo and the name as the heading', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('PadBench');
  await expect(heading.locator('svg')).toHaveCount(2);
});
