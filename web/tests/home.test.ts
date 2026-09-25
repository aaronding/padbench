import { expect, test } from '@playwright/test';

// A smoke test for the built site: the home page prerenders and loads.
test('the home page says hello', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('padbench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hello, world');
});
