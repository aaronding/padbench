import { expect, test } from '@playwright/test';

// A smoke test for the built site: the home page prerenders, loads and starts reading.
test('the home page says what padbench is, and asks for a controller', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('PadBench');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(
    page.getByRole('heading', {
      name: 'A gamepad tester that measures, not just lights up buttons'
    })
  ).toBeVisible();
  await expect(page.getByText('Waiting for a controller')).toBeVisible();
});

test('every page names its own address on padbench.com as the canonical one', async ({ page }) => {
  for (const path of ['/', '/about', '/privacy']) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<link rel="canonical" href="https://padbench.com${path}"`);
  }
  // And on the page as it moves to another.
  await page.goto('/?from=a-link');
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute('href', 'https://padbench.com/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click();
  await expect(canonical).toHaveAttribute('href', 'https://padbench.com/about');
  await expect(canonical).toHaveCount(1);
});
