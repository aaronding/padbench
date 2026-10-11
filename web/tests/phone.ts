import type { Page } from '@playwright/test';

// A phone's browser, for the tests of the tester's phone layouts, which only a phone's browser
// gets, by its user agent (static/mode.js); a narrow window on a computer keeps the computer's.

/** Safari's user agent on an iPhone. */
export const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

/** Makes the page Safari's on an iPhone, which has no WebHID. */
export async function phoneBrowser(page: Page): Promise<void> {
  await page.addInitScript((agent) => {
    Object.defineProperty(navigator, 'userAgent', { get: () => agent });
    delete (Navigator.prototype as { hid?: unknown }).hid;
  }, IPHONE);
}
