import { expect, test } from '@playwright/test';

// The keyboard read as a controller in a browser: keyboard mode turned on, keys pressed in the
// focused test area, the exit key, and a key mapped anew and remembered.

test('a keyboard is read as a controller inside its test area', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Use a keyboard as a controller' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  const card = page.locator('article.controller', {
    has: page.getByRole('heading', { name: 'Keyboard' })
  });
  await expect(card).toBeVisible();
  const south = card.locator('li[data-control="south"]');
  const up = card.locator('li[data-control="dpad_up"]');
  await expect(south).toHaveAttribute('data-pressed', 'false');

  // Outside the area, a mapped key is the page's, and the keyboard reads nothing.
  await toggle.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(south).toHaveAttribute('data-pressed', 'false');
  await page.keyboard.up('ShiftLeft');

  const area = page.getByRole('application', { name: 'Keyboard test area' });
  await area.focus();
  await expect(area).toContainText('Press Escape to leave.');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('ArrowUp');
  await expect(south).toHaveAttribute('data-pressed', 'true');
  await expect(up).toHaveAttribute('data-pressed', 'true');
  await page.keyboard.up('ShiftLeft');
  await expect(south).toHaveAttribute('data-pressed', 'false');

  // Escape leaves the area, and releases what was still held.
  await page.keyboard.press('Escape');
  await expect(area).not.toBeFocused();
  await expect(up).toHaveAttribute('data-pressed', 'false');
  await page.keyboard.up('ArrowUp');

  // A new key for south, taken from the next key pressed.
  await page.getByText('Key mapping').click();
  await page.getByRole('button', { name: 'Change the key for A' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Change the key for A' }).click();
  await page.keyboard.press('KeyJ');
  await expect(page.locator('tr[data-control="south"] kbd')).toHaveText('J');

  // The keyboard came back under a new id with the new map: the old key no longer presses.
  await area.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(card.locator('li[data-control="south"]')).toHaveAttribute('data-pressed', 'false');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyJ');
  await expect(card.locator('li[data-control="south"]')).toHaveAttribute('data-pressed', 'true');
  await page.keyboard.up('KeyJ');

  // Tab still leaves the area, since it is not mapped.
  await page.keyboard.press('Tab');
  await expect(area).not.toBeFocused();

  await toggle.click();
  await expect(card).toHaveCount(0);

  // Keyboard mode is off on every load; the map is remembered.
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await page.getByText('Key mapping').click();
  await expect(page.locator('tr[data-control="south"] kbd')).toHaveText('J');
});
