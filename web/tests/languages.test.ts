import { expect, test, type Page } from '@playwright/test';
import { phoneBrowser } from './phone';

// How a visitor gets a language (docs/plan.md, Translations from day one): on an English address,
// the script in <head> sends the page to the visitor's saved language, or the first in the
// browser's list padbench has, before it draws; a Chinese address always opens in Chinese; and the
// language picker saves the choice it makes, so it wins from then on. A language no native speaker
// has reviewed, as Japanese, says AI translated it, where the language is chosen and in About, with
// a way into Feedback; the others say nothing.

/** Saves a language as the picker does, before the page's scripts run. */
async function saved(page: Page, language: string): Promise<void> {
  await page.addInitScript((language) => {
    localStorage.setItem('PARAGLIDE_LOCALE', language);
  }, language);
}

/** The page's language, as <html> says once it has settled at its address. */
function language(page: Page) {
  return page.locator('html');
}

test.describe('in a browser that lists Simplified Chinese first', () => {
  test.use({ locale: 'zh-CN' });

  test('an English address opens in Chinese, its query and its part kept', async ({ page }) => {
    await page.goto('/privacy?from=a-link#top');
    await expect(page).toHaveURL(/\/zh-Hans\/privacy\?from=a-link#top$/);
    await expect(language(page)).toHaveAttribute('lang', 'zh-Hans');
    await page.goto('/');
    await expect(page).toHaveURL(/\/zh-Hans$/);
    await expect(page.locator('#landing-title')).toHaveText('在线游戏手柄测试');
  });

  test('English, saved by the picker, stays English', async ({ page }) => {
    await saved(page, 'en');
    await page.goto('/');
    await expect(language(page)).toHaveAttribute('lang', 'en');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('#landing-title')).toHaveText('Online Gamepad & Controller Tester');
  });

  test('the picker saves the language it goes to, which then wins', async ({ page }) => {
    await page.goto('/zh-Hans/about');
    await page.locator('footer.status select[data-language]').selectOption('en');
    await expect(page).toHaveURL(/\/about$/);
    await expect(language(page)).toHaveAttribute('lang', 'en');
    expect(await page.evaluate(() => localStorage.getItem('PARAGLIDE_LOCALE'))).toBe('en');
    // Back on an English address, the saved choice wins from the browser's list.
    await page.goto('/');
    await expect(language(page)).toHaveAttribute('lang', 'en');
    await page.locator('footer.status select[data-language]').selectOption('zh-Hans');
    await expect(page).toHaveURL(/\/zh-Hans$/);
    await expect(language(page)).toHaveAttribute('lang', 'zh-Hans');
  });
});

test.describe('in a browser that lists Traditional Chinese, as Taiwan writes it', () => {
  test.use({ locale: 'zh-TW' });

  test('an English address opens in Traditional Chinese, not Simplified', async ({ page }) => {
    await page.goto('/about');
    await expect(page).toHaveURL(/\/zh-Hant\/about$/);
    await expect(language(page)).toHaveAttribute('lang', 'zh-Hant');
  });
});

test.describe('in a browser that lists Japanese first', () => {
  test.use({ locale: 'ja-JP' });

  test('an English address opens in Japanese', async ({ page }) => {
    await page.goto('/about');
    await expect(page).toHaveURL(/\/ja\/about$/);
    await expect(language(page)).toHaveAttribute('lang', 'ja');
    await page.goto('/');
    await expect(page).toHaveURL(/\/ja$/);
    await expect(page.locator('#landing-title')).toHaveText(
      'オンライン ゲームパッド・コントローラーテスター'
    );
  });

  test('the status bar says AI translated it, and the mark opens Feedback', async ({ page }) => {
    await page.goto('/ja');
    const mark = page.locator('footer.status [data-unreviewed]');
    await expect(mark).toHaveText('AI 翻訳');
    await expect(mark).toHaveAttribute('title', /この日本語訳は AI が作成したものです/);
    await mark.click();
    await expect(page.locator('dialog[open]')).toContainText('フィードバック');
    await expect(page.locator('dialog[open] textarea')).toBeVisible();
  });

  test('About says AI translated it, and its link opens Feedback over About', async ({ page }) => {
    await page.goto('/ja/about');
    const note = page.locator('dialog[open] [data-unreviewed]');
    await expect(note).toContainText('この日本語訳は AI が作成したものです');
    await note.getByRole('button', { name: 'フィードバック' }).click();
    await expect(page.locator('dialog[open] textarea')).toBeVisible();
    // Back closes Feedback, and About is there again.
    await page.goBack();
    await expect(page.locator('dialog[open] [data-unreviewed]')).toBeVisible();
    await expect(page).toHaveURL(/\/ja\/about$/);
  });

  test("the phone's menu says so under the language, and the mark opens Feedback", async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await phoneBrowser(page);
    await page.goto('/ja');
    await expect(page.locator('footer.status')).toBeHidden();
    await page.getByRole('button', { name: 'メニュー', exact: true }).first().click();
    const note = page.locator('.phone-settings [data-unreviewed]');
    await expect(note).toHaveText('AI 翻訳');
    await note.click();
    await expect(page.locator('dialog[open] textarea')).toBeVisible();
  });
});

test.describe('in a browser in English', () => {
  test.use({ locale: 'en-US' });

  test('Chinese, saved by the picker, wins on an English address', async ({ page }) => {
    await saved(page, 'zh-Hans');
    await page.goto('/about');
    await expect(page).toHaveURL(/\/zh-Hans\/about$/);
    await expect(language(page)).toHaveAttribute('lang', 'zh-Hans');
  });

  test('a language a native speaker has reviewed, or English, says nothing of AI', async ({
    page
  }) => {
    for (const address of ['/', '/about', '/zh-Hans', '/zh-Hans/about', '/zh-Hant/about']) {
      await page.goto(address);
      await expect(page.locator('footer.status')).toBeVisible();
      await expect(page.locator('[data-unreviewed]')).toHaveCount(0);
    }
  });

  test('a link to a Chinese address opens in Chinese, whatever is saved', async ({ page }) => {
    await saved(page, 'en');
    await page.goto('/zh-Hans/privacy');
    await expect(page).toHaveURL(/\/zh-Hans\/privacy$/);
    await expect(language(page)).toHaveAttribute('lang', 'zh-Hans');
  });
});

// The app's headline leaves the browser out, whichever half a language names it in: Chinese names
// it first, as Japanese does, where English names it last.
for (const [address, does, browser] of [
  ['/', 'Test everything', 'in your browser'],
  ['/zh-Hans', '全面测试你的手柄', '在浏览器中'],
  ['/zh-Hant', '全面測試你的控制器', '在瀏覽器中'],
  ['/ja', 'すべてをテスト', 'ブラウザーだけで']
]) {
  test(`in the app, the headline at ${address} says what padbench does, without the browser`, async ({
    page
  }) => {
    // A fake Tauri host whose engine never answers, so the landing stays.
    await page.addInitScript(() => {
      (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: () => new Promise(() => {})
      };
    });
    await page.goto(address);
    const headline = page.locator('#app-landing-title');
    await expect(headline).toBeVisible();
    // The words drawn, where toHaveText would read the hidden half too.
    expect((await headline.innerText()).trim()).toBe(does);
    await expect(headline.getByText(browser)).toBeHidden();
    await expect(headline.getByText(does)).toHaveCSS('background-image', 'none');
  });
}
