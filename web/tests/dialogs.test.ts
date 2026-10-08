import { expect, test } from '@playwright/test';

// The dialogs (docs/plan.md, Dialogs): About and Privacy at their own addresses, prerendered, and
// opening over the tester; the others on shallow routes; and Back, Escape, the close button and
// the backdrop all closing them. A test clicks on the tester once the page has run, as the status
// bar says: until then a link is the browser's to follow, loading its address afresh, and a button
// does nothing.

test('About opens over the tester at its own address, and Back closes it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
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

test('the build serves its version at /version.json, the one About shows', async ({ page }) => {
  const response = await page.request.get('/version.json');
  const { version } = (await response.json()) as { version: string };
  expect(version).toMatch(/^\d+\.\d+\.\d+/);
  await page.goto('/about');
  await expect(page.getByRole('dialog', { name: 'About PadBench' })).toContainText(version);
});

test('the close button goes back too, so Forward opens the dialog again', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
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
  await expect(page).toHaveTitle('PadBench · Gamepad tester');
});

test("/privacy says what the website keeps and how to erase it, and nothing of the app's", async ({
  page
}) => {
  const html = await (await page.request.get('/privacy')).text();
  for (const text of [
    'the same file for every visitor',
    'Feedback goes to padbench.com only when you press Send',
    'counts it by that address for a minute',
    'Choosing Auto erases it.',
    'The controllers you allowed through WebHID',
    "Clearing this site's data in your browser erases all of it."
  ]) {
    expect(html).toContain(text);
  }
  for (const text of ['WebView2', 'Check for updates', 'LOCALAPPDATA']) {
    expect(html).not.toContain(text);
  }
});

test("in the app, Privacy says what the app keeps and how to erase it, and nothing of the website's", async ({
  page
}) => {
  // A fake Tauri host whose engine never answers.
  await page.addInitScript(() => {
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      unregisterCallback: () => {},
      invoke: () => new Promise(() => {})
    };
  });
  await page.goto('/');
  // In the app the engine reads the pads, and this one stays starting.
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'starting');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Private by default' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toContainText('only when you press Check for updates');
  await expect(privacy).toContainText('Feedback goes to padbench.com only when you press Send');
  await expect(privacy).toContainText('Delete the application data');
  await expect(privacy).toContainText("Microsoft's WebView2");
  await expect(privacy).not.toContainText('Cloudflare');
  await expect(privacy).not.toContainText('WebHID');
});

test('Feedback opens on a shallow route: the address stays, and Back closes it', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const open = () =>
    page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  await open();
  const feedback = page.getByRole('dialog', { name: 'Send feedback' });
  await expect(feedback).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(feedback).toBeHidden();

  // A press on the backdrop closes it too.
  await open();
  await expect(feedback).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(feedback).toBeHidden();
});

test('Feedback posts exactly what it shows, and only when Send is pressed', async ({ page }) => {
  // The Worker's endpoint, played by the test: what reaches it, and every other post.
  const sent: unknown[] = [];
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') posts.push(request.url());
  });
  await page.route('**/api/feedback', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Send feedback' });
  const happened = feedback.getByRole('textbox', { name: 'What happened' });
  await happened.fill('Show the dead zone.');
  // No field for an address: what happened says to include one for a reply. The honeypot is
  // hidden from everyone but bots.
  await expect(feedback.getByRole('textbox')).toHaveCount(1);
  await expect(happened).toHaveAttribute(
    'placeholder',
    /Include your email if you'd like a reply\.$/
  );
  await feedback.getByText('What the test details are').click();
  const shown = feedback.locator('[data-test-details]');
  await expect(shown).toContainText('PadBench 0.1.0');
  await expect(shown).toContainText('No controller connected.');
  const details = await shown.textContent();

  // It can be about more than one thing.
  await feedback.getByRole('checkbox', { name: 'An idea' }).check();
  await feedback.getByRole('checkbox', { name: "Something's wrong" }).check();
  expect(posts).toEqual([]);
  await feedback.getByRole('button', { name: 'Send feedback' }).click();
  await expect(feedback.getByRole('status')).toHaveText('Sent. Thank you!');
  expect(sent).toEqual([{ about: ['bug', 'idea'], message: 'Show the dead zone.', details }]);
  // Sent, so the form is ready for the next.
  await expect(happened).toHaveValue('');
  await expect(feedback.getByRole('checkbox', { name: 'An idea' })).not.toBeChecked();

  // Without the test details, only what was written.
  await happened.fill('  The trigger meters lag.  ');
  await feedback.getByRole('checkbox', { name: 'Include the test details' }).uncheck();
  await feedback.getByRole('button', { name: 'Send feedback' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ about: [], message: 'The trigger meters lag.' });
  expect(posts).toHaveLength(2);

  // Or by hand: the address.
  await expect(feedback.getByRole('link', { name: 'contact@padbench.com' })).toHaveAttribute(
    'href',
    'mailto:contact@padbench.com'
  );
});

test('in the app, Feedback posts to padbench.com, which allows the app to', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      unregisterCallback: () => {},
      invoke: () => new Promise(() => {})
    };
  });
  const sent: string[] = [];
  await page.route('https://padbench.com/api/feedback', async (route) => {
    sent.push(route.request().url());
    await route.fulfill({
      status: 204,
      headers: { 'access-control-allow-origin': new URL(page.url()).origin }
    });
  });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'starting');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Send feedback' });
  await feedback.getByRole('textbox', { name: 'What happened' }).fill('The app works.');
  await feedback.getByRole('button', { name: 'Send feedback' }).click();
  await expect(feedback.getByRole('status')).toHaveText('Sent. Thank you!');
  expect(sent).toEqual(['https://padbench.com/api/feedback']);
});

test('Feedback sends nothing until something is written, and keeps it when it fails', async ({
  page
}) => {
  const sent: unknown[] = [];
  let status = 500;
  await page.route('**/api/feedback', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status });
  });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Send feedback' });
  const happened = feedback.getByRole('textbox', { name: 'What happened' });
  const send = feedback.getByRole('button', { name: 'Send feedback' });

  // Nothing written, or only spaces: the browser asks for it, and nothing goes.
  await send.click();
  await happened.fill('   ');
  await send.click();
  await expect(happened).toHaveValue('');
  expect(await happened.evaluate((box: HTMLTextAreaElement) => box.validity.valueMissing)).toBe(
    true
  );
  expect(sent).toEqual([]);

  // Refused, or too many at once: it says so, and what was written stays to try again.
  await happened.fill('The left stick drifts.');
  await send.click();
  const said = feedback.getByRole('status');
  await expect(said).toHaveText(
    "It couldn't be sent. Try again in a minute, or email it to contact@padbench.com."
  );
  await expect(happened).toHaveValue('The left stick drifts.');
  status = 429;
  await send.click();
  await expect.poll(() => sent.length).toBe(2);
  await expect(said).toContainText("It couldn't be sent.");

  // Closed and opened again, the dialog starts afresh.
  await page.keyboard.press('Escape');
  await expect(feedback).toBeHidden();
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  await expect(said).toHaveText('');
  status = 204;
  await send.click();
  await expect(said).toHaveText('Sent. Thank you!');
  expect(sent).toHaveLength(3);
});

test("on a phone, the tabs' More holds the mode and the language, and opens the dialogs", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.getByRole('button', { name: 'More' }).click();
  const more = page.locator('nav.phone-tabs');
  await expect(more.getByRole('group', { name: 'Mode' })).toBeVisible();
  await expect(more.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await more.getByRole('button', { name: 'Privacy' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toBeVisible();
  // The dialog fills the screen.
  const box = (await privacy.boundingBox())!;
  expect(Math.round(box.width)).toBe(390);
  await page.goBack();
  await expect(privacy).toBeHidden();
});

test('the bottom bar holds the mode and the language, and there is no Settings', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
  await expect(
    page.getByRole('contentinfo').getByRole('combobox', { name: 'Language' })
  ).toHaveValue('en');
  const bar = page.getByRole('contentinfo');
  await bar.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(bar.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
});
