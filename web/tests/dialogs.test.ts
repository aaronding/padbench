import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { phoneBrowser } from './phone';

// The dialogs (docs/plan.md, Dialogs): About and Privacy at their own addresses, prerendered, and
// opening over the tester; the others on shallow routes; and Back, Escape, the close button and
// the backdrop all closing them. A test clicks on the tester once the page has run, as the status
// bar says: until then a link is the browser's to follow, loading its address afresh, and a button
// does nothing.

// The website's version, which About and the test details show, read from web/package.json as the
// build reads it, so the tests hold when a release sets a new one.
const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
) as { version: string };

test('About opens over the tester at its own address, and Back closes it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click();
  const about = page.getByRole('dialog', { name: 'About PadBench' });
  await expect(about).toBeVisible();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page).toHaveTitle('About · PadBench');
  await expect(about).toContainText(version);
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
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toContainText('Your data stays on this device');
  await privacy.getByRole('button', { name: 'Close' }).click();
  await expect(privacy).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(privacy).toBeVisible();
});

test('/about and /privacy are prerendered, and open with their dialog', async ({ page }) => {
  // What a search engine fetches: the dialog's text in the page's own HTML, with its own <h1>
  // and without the home page's below-the-fold SEO guide duplicated underneath it.
  const privacyHtml = await (await page.request.get('/privacy')).text();
  expect(privacyHtml).toContain('<title>Privacy · PadBench</title>');
  expect(privacyHtml).toContain('Your data stays on this device unless you choose to send it.');
  expect(privacyHtml).not.toContain('data-seo-content');
  expect(privacyHtml).toMatch(/<h1\b[^>]*>Privacy<\/h1>/);
  expect(privacyHtml).not.toMatch(/<h1\b[^>]*>Online Gamepad/);

  const aboutHtml = await (await page.request.get('/about')).text();
  expect(aboutHtml).toContain('<title>About · PadBench</title>');
  expect(aboutHtml).not.toContain('data-seo-content');
  expect(aboutHtml).toMatch(/<h1\b[^>]*>About PadBench<\/h1>/);
  expect(aboutHtml).not.toMatch(/<h1\b[^>]*>Online Gamepad/);

  await page.goto('/about');
  const about = page.getByRole('dialog', { name: 'About PadBench' });
  await expect(about).toBeVisible();
  // Arrived at directly, closing it goes on to the tester, in place of the dialog's address.
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('Gamepad Tester – Controller, Drift & Polling Rate · PadBench');
  // Once on /, the homepage guide and its H1 are mounted.
  await expect(page.locator('[data-seo-content]')).toBeVisible();
  await expect(page.locator('h1#landing-title')).toHaveText('Online Gamepad & Controller Tester');
});

test("/privacy says what the website keeps and how to erase it, and nothing of the app's", async ({
  page
}) => {
  const html = await (await page.request.get('/privacy')).text();
  for (const text of [
    "The page loads only PadBench's own files from padbench.com. No cookies, no analytics scripts.",
    'Feedback goes to padbench.com only when you press Send',
    'counts it by your address for a minute',
    'Your settings: light or dark mode',
    'and the source you chose',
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
  await expect(privacy).not.toContainText('the source you chose');
});

test('the status bar says when a source needs attention, and its chip opens the input sources', async ({
  page
}) => {
  // On the website every source is live, so the bar has nothing to say of them.
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('footer.status button.chip')).toHaveCount(0);

  // In the app, a fake Tauri host whose engine never answers, so it stays starting.
  await page.addInitScript(() => {
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      unregisterCallback: () => {},
      invoke: () => new Promise(() => {})
    };
  });
  await page.reload();
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'starting');
  const chip = page.locator('footer.status button.chip');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveText('Reading controllers through the PadBench engine. Starting…');
  await chip.click();
  const sources = page.getByRole('dialog', { name: 'Input sources' });
  await expect(sources).toBeVisible();
  const engine = sources.locator('[data-source="engine"]');
  await expect(engine).toContainText('Starting…');
  await expect(engine).toContainText(
    'Every report the controller sends, even while a game has focus.'
  );
  // On a shallow route, so Back closes it.
  await page.goBack();
  await expect(sources).toBeHidden();
});

test('Feedback opens on a shallow route: the address stays, and Back closes it', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const open = () =>
    page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  await open();
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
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
  // Isolate from any real controller plugged into the test machine.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [null, null, null, null]
    });
  });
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
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  const message = feedback.getByRole('textbox', { name: 'What would you like to tell us?' });
  await message.fill('Show the dead zone.');
  // No field for an address: the message says to include one for a reply. The honeypot is
  // hidden from everyone but bots.
  await expect(feedback.getByRole('textbox')).toHaveCount(1);
  await expect(message).toHaveAttribute(
    'placeholder',
    /Include your email if you'd like a reply\.$/
  );

  // "test details", in "Include the test details", shows them and hides them again, and leaves
  // the checkbox as it was.
  const include = feedback.getByRole('checkbox', { name: 'Include the test details' });
  const show = feedback.getByRole('button', { name: 'test details' });
  const shown = feedback.locator('[data-test-details]');
  await expect(shown).toBeHidden();
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await show.click();
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await expect(shown).toContainText(`PadBench ${version}`);
  await expect(shown).toContainText('No controller connected.');
  await expect(include).toBeChecked();
  const details = await shown.textContent();

  expect(posts).toEqual([]);
  await feedback.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(feedback.getByRole('status')).toHaveText('Sent. Thank you!');
  expect(sent).toEqual([{ message: 'Show the dead zone.', details }]);
  // Sent, so the form is ready for the next.
  await expect(message).toHaveValue('');

  // Without the test details, only what was written. The sentence's other words tick the
  // checkbox, as a label does.
  await message.fill('  The trigger meters lag.  ');
  await feedback.locator('label', { hasText: 'Include the' }).click();
  await expect(include).not.toBeChecked();
  await show.click();
  await expect(shown).toBeHidden();
  await feedback.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ message: 'The trigger meters lag.' });
  expect(posts).toHaveLength(2);

  // Or by email: the address, in a sentence of its own under the form.
  await expect(feedback.getByText('Or email us at contact@padbench.com')).toBeVisible();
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
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  await feedback
    .getByRole('textbox', { name: 'What would you like to tell us?' })
    .fill('The app works.');
  await feedback.getByRole('button', { name: 'Send', exact: true }).click();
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
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  const message = feedback.getByRole('textbox', { name: 'What would you like to tell us?' });
  const send = feedback.getByRole('button', { name: 'Send', exact: true });

  // Nothing written, or only spaces: the browser asks for it, and nothing goes.
  await send.click();
  await message.fill('   ');
  await send.click();
  await expect(message).toHaveValue('');
  expect(await message.evaluate((box: HTMLTextAreaElement) => box.validity.valueMissing)).toBe(
    true
  );
  expect(sent).toEqual([]);

  // Refused, or too many at once: it says so, and what was written stays to try again.
  await message.fill('The left stick drifts.');
  await send.click();
  const said = feedback.getByRole('status');
  await expect(said).toHaveText(
    "It couldn't be sent. Try again in a minute, or email it to contact@padbench.com."
  );
  await expect(message).toHaveValue('The left stick drifts.');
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

test("on a phone, the top bar's menu holds settings and navigation, while the footer opens the dialogs", async ({
  page
}) => {
  await phoneBrowser(page);
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [null, null, null, null]
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('header.top [data-mobile-nav]')).toBeHidden();

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const menu = page.locator('.phone-menu .drawer');
  await expect(menu.locator('button.mode-toggle')).toBeVisible();
  await expect(menu.getByRole('combobox', { name: 'Language' })).toBeVisible();
  for (const nav of ['Tester', 'Polling rate', 'Games', 'Help']) {
    await expect(menu.getByRole('button', { name: nav, exact: true })).toBeVisible();
  }
  for (const footerOnly of ['About', 'Privacy', 'Feedback']) {
    await expect(menu.getByRole('button', { name: footerOnly, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  const foot = page.locator('footer.web-foot');
  await expect(foot.locator('select[data-language]')).toBeHidden();
  await foot.getByRole('link', { name: 'Privacy' }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toBeVisible();
  // The dialog fills the screen.
  const box = (await privacy.boundingBox())!;
  expect(Math.round(box.width)).toBe(390);
  await page.goBack();
  await expect(privacy).toBeHidden();

  // Held sideways with a connected pad, the home tester locks to one screen and hides the footer,
  // so Settings surfaces Feedback, About and Privacy there without ever duplicating a visible footer.
  await page.setViewportSize({ width: 734, height: 343 });
  await page.evaluate(() => {
    const pad = {
      id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: performance.now(),
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [pad, null, null, null]
    });
    const event = new Event('gamepadconnected');
    Object.defineProperty(event, 'gamepad', { value: pad });
    window.dispatchEvent(event);
  });
  await expect(foot).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('tab', { name: 'Settings', exact: true }).click();
  for (const dialogLink of ['Feedback', 'About', 'Privacy']) {
    await expect(menu.getByRole('button', { name: dialogLink, exact: true })).toBeVisible();
  }
});

// The language is a box with its name drawn over it, so the name must be as tall as the box, and as
// large as the text beside it, or it sits at the box's top in smaller type. A touch device's rows
// are taller than a mouse's, so both are checked.
for (const touch of [false, true]) {
  test.describe(touch ? 'on a phone touched by a finger' : 'on a phone used with a mouse', () => {
    test.use({ hasTouch: touch });

    test("the phone menu's language name fills its box, in the size of the text beside it", async ({
      page
    }) => {
      await phoneBrowser(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/');
      await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      const menu = page.locator('.phone-menu .drawer');
      await expect(menu.locator('.language .shown')).toBeVisible();

      const measured = await menu.evaluate((drawer) => {
        const of = (selector: string) => {
          const element = drawer.querySelector(selector)!;
          const { top, height } = element.getBoundingClientRect();
          return { top, height, size: getComputedStyle(element).fontSize };
        };
        return {
          coarse: matchMedia('(pointer: coarse)').matches,
          box: of('.language select'),
          name: of('.language .shown'),
          beside: of('.mode-toggle')
        };
      });
      expect(measured.coarse).toBe(touch);
      expect(measured.box.height).toBe(touch ? 48 : 36);
      expect(measured.name.top).toBe(measured.box.top);
      expect(measured.name.height).toBe(measured.box.height);
      expect(measured.name.size).toBe(measured.beside.size);
    });
  });
}

test('the bottom bar holds the mode and the language, and there is no Settings', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
  const top = page.locator('header.top');
  await expect(top.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  await top.locator('button.mode-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(top.locator('button.mode-toggle')).toHaveAccessibleName('Light');
});
