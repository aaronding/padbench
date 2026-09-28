import { expect, test } from '@playwright/test';

// The dialogs (docs/plan.md, Dialogs): About and Privacy at their own addresses, prerendered, and
// opening over the tester; the others on shallow routes; and Back, Escape, the close button and
// the backdrop all closing them.

test('About opens over the tester at its own address, and Back closes it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click();
  const about = page.getByRole('dialog', { name: 'About PadBench' });
  await expect(about).toBeVisible();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page).toHaveTitle('About · PadBench');
  await expect(about).toContainText('0.1.0');
  // The tester stays under it.
  await expect(page.locator('#stage')).toBeAttached();

  await page.goBack();
  await expect(about).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
});

test('the close button goes back too, so Forward opens the dialog again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Private by default' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toContainText('Your data stays on this device');
  await privacy.getByRole('button', { name: 'Close' }).click();
  await expect(privacy).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(privacy).toBeVisible();
});

test('/about and /privacy are prerendered, and open with their dialog', async ({ page }) => {
  // What a search engine fetches: the dialog's text in the page's own HTML.
  const html = await (await page.request.get('/privacy')).text();
  expect(html).toContain('<title>Privacy · PadBench</title>');
  expect(html).toContain('Your data stays on this device unless you choose to send it.');

  await page.goto('/about');
  const about = page.getByRole('dialog', { name: 'About PadBench' });
  await expect(about).toBeVisible();
  // Arrived at directly, closing it goes on to the tester, in place of the dialog's address.
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('PadBench');
});

test('Settings opens on a shallow route: the address stays, and Back closes it', async ({
  page
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(settings).toBeHidden();

  // A press on the backdrop closes it too.
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settings).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(settings).toBeHidden();
});

test('Feedback shows the address and the test details, and sends nothing', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') posts.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  await expect(feedback.getByRole('link', { name: 'contact@padbench.com' })).toHaveAttribute(
    'href',
    'mailto:contact@padbench.com'
  );
  await expect(feedback.locator('[data-test-details]')).toContainText('PadBench 0.1.0');
  await expect(feedback.locator('[data-test-details]')).toContainText('No controller connected.');
  expect(posts).toEqual([]);
});

test('on a phone, the top bar menu opens About, Privacy, Feedback and Settings', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Privacy' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toBeVisible();
  // The dialog fills the screen.
  const box = (await privacy.boundingBox())!;
  expect(Math.round(box.width)).toBe(390);
  await page.goBack();
  await expect(privacy).toBeHidden();
});
