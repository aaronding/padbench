import { expect, test } from '@playwright/test';

// The global error handler (docs/plan.md, Feedback): an error nothing caught shows a notice, over
// any page, with Copy details and where to send them, since PadBench reports nothing itself; and
// /about names the same address.

test('an error nothing caught shows a notice that copies its details', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const notice = page.getByRole('alert').filter({ hasText: 'Something went wrong in PadBench.' });
  await expect(notice).toHaveCount(0);

  // Thrown and never caught, and rejected and never handled.
  await page.evaluate(() => {
    setTimeout(() => {
      throw new TypeError('the pad went away');
    });
  });
  await expect(notice).toBeVisible();
  await page.evaluate(() => {
    void Promise.reject(new RangeError('no answer'));
  });
  await expect(notice.getByRole('link', { name: 'contact@padbench.com' })).toHaveAttribute(
    'href',
    'mailto:contact@padbench.com'
  );

  await notice.getByRole('button', { name: 'Copy details' }).click();
  await expect(notice.getByRole('button', { name: 'Copied' })).toBeVisible();
  // The clipboard gives Windows' line endings back on Windows.
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
    '\r\n',
    '\n'
  );
  expect(copied).toMatch(/^PadBench \d+\.\d+\.\d+/);
  expect(copied).toContain('\nPage: /\n');
  expect(copied).toContain('\nTypeError: the pad went away\n');
  expect(copied).toContain('\nRangeError: no answer');
  await notice.getByText('What the details are').click();
  await expect(notice).toContainText('TypeError: the pad went away');

  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('/about names the contact address in its own page', async ({ page }) => {
  const html = await (await page.request.get('/about')).text();
  expect(html).toContain('href="mailto:contact@padbench.com"');
});
