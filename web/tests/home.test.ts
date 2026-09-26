import { expect, test } from '@playwright/test';

// A smoke test for the built site: the home page prerenders, loads and starts reading.
test('the home page asks for a controller', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('PadBench');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('PadBench');
  await expect(
    page.getByText("Reading controllers through the browser's Gamepad API.")
  ).toBeVisible();
  await expect(page.getByText('Connect a controller and press any button.')).toBeVisible();
});
