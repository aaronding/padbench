import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { helpPages } from './help-words';
import { phoneBrowser } from './phone';

// The screen in each language it is translated into (docs/plan.md, Translations from day one):
// Simplified and Traditional Chinese and Japanese, which set taller than English and in the
// system's fonts, Japanese's words often longer too. At each size the tester is laid out for,
// upright and sideways on a phone, in light and dark, with a pad and without, and with its "?", its
// menus and its dialogs open, no text runs past its box, and nothing is left in English but what is
// printed on a pad or named by its maker; and so on each of Help's pages, which are in Simplified
// Chinese, in Simplified Chinese too on Traditional Chinese's pages, and in English on Japanese's,
// until Help is translated.

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

/** The languages, each with its name in English for the tests' titles. */
const LANGUAGES = {
  'zh-Hans': 'Simplified Chinese',
  'zh-Hant': 'Traditional Chinese',
  ja: 'Japanese'
} as const;
type Language = keyof typeof LANGUAGES;

/** Each language's messages, by which the tests find what they press. */
const WORDS = Object.fromEntries(
  Object.keys(LANGUAGES).map((language) => [
    language,
    JSON.parse(readFileSync(new URL(`../messages/${language}.json`, import.meta.url), 'utf8'))
  ])
) as Record<Language, Record<string, string>>;
const HELP: Record<string, string> = JSON.parse(
  readFileSync(new URL('../messages/help/zh-Hans.json', import.meta.url), 'utf8')
);

test.use({ locale: 'zh-CN' });

/** Fakes the Gamepad API in the page, with a DualSense to plug in. */
async function fakeGamepad(page: Page): Promise<void> {
  await page.addInitScript((id) => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    Object.assign(window, {
      connectPad() {
        const pad = {
          id,
          index: 0,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        };
        slots[0] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    });
  }, DUALSENSE);
}

async function connect(page: Page): Promise<void> {
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
}

/** What is past its box on the page as it stands: text wider than its box, text a box clips, or
 * a line more than its box holds. A glyph reaching a few pixels above or below a tight line, as
 * the landing's headline does in English too, is none of these. Scrolling boxes, which hold more
 * than they show on purpose, and what screen readers alone read, are left out. */
function overflowing(page: Page) {
  return page.evaluate(() => {
    const unseen = (element: Element) =>
      element.closest('.visually-hidden, [hidden], svg') !== null ||
      !element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const found: string[] = [];
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element);
      if (['inline', 'contents', 'none'].includes(style.display)) continue;
      if (/auto|scroll/.test(style.overflowX + style.overflowY)) continue;
      const text = [...element.childNodes].some(
        (node) =>
          node.textContent?.trim() &&
          (node.nodeType === Node.TEXT_NODE ||
            (node instanceof Element && getComputedStyle(node).display === 'inline'))
      );
      if (!text || unseen(element)) continue;
      // A box clipped to a pixel is for screen readers alone, as the pad tools' names are on a
      // narrow stage.
      const box = element.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
      const across = element.scrollWidth - element.clientWidth;
      const down = element.scrollHeight - element.clientHeight;
      const clips = style.overflowX !== 'visible' || style.overflowY !== 'visible';
      if (across > 1 || (clips && down > 1) || down > line / 2) {
        found.push(`${element.localName}.${element.className}: “${element.textContent?.trim()}”`);
      }
    }
    return found;
  });
}

/** Words in Latin letters the page shows that are neither printed on a pad, nor a name, nor a unit:
 * what is left in English. */
function english(page: Page) {
  return page.evaluate(() => {
    const kept = new Set(
      [
        'PadBench padbench com Sony DualSense Wireless Controller Gamepad API WebHID WebUSB',
        'USB Chrome Edge Safari Firefox Windows Mac Xbox PlayStation Nintendo Switch Pro Joy Con',
        'Steam XInput SInput HID GP2040 CE SDL GameControllerDB Microsoft Store WebView2',
        'Cloudflare Cookie contact LOCALAPPDATA desktop MIT KM MPH km mph Hz ms ID IDs',
        'Select Start SOCD ARM64 x64 H2 Gamepad DualShock iPhone iPad',
        // Help's: makers, products, systems and their settings, keys, and the names of
        // GP2040-CE's modes, as its own pages print them.
        'Apple macOS iOS iPadOS Sequoia Linux Android udev uaccess hidraw Snap DirectInput WinUSB',
        'One Series Game Razer Panthera Hitbox GameSir reWASD Chromium Brave Opera Vivaldi Tor',
        'Browser LibreWolf resist fingerprinting Ctrl Alt Shift ABS hat switch Simultaneous',
        'Opposite Cardinal Directions Off Last First Win Neutral Priority',
        // Japanese's own words, written in Latin letters: a first-person shooter is an FPS, and
        // GitHub's issues are Issues.
        'FPS Issue HOME Bluetooth TMR HORI Elite Edge GHz Web'
      ]
        .join(' ')
        .split(' ')
    );
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const left = new Set<string>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement!;
      // What the pad reports, its id and mapping, is shown as code, as it came.
      if (element.closest('.visually-hidden, script, style, code, [lang="en"]')) continue;
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      // Words of letters alone: an id's hexadecimal digits, as 0ce6, are none.
      // An address or a version, as padbench.com/privacy or 0.5.0-alpha.1, is none either.
      const words = node.textContent!.replace(/\S*[./]\S*/g, ' ');
      for (const [word] of words.matchAll(/(?<![A-Za-z0-9])[A-Za-z]{3,}(?![A-Za-z0-9])/g)) {
        if (!kept.has(word)) left.add(word);
      }
    }
    return [...left];
  });
}

/** Checks the page as it stands, and goes on to the next view whatever it finds, so a test reports
 * every view that is wrong. */
async function checked(page: Page, view: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect.soft(await overflowing(page), `past its box: ${view}`).toEqual([]);
  expect.soft(await english(page), `in English: ${view}`).toEqual([]);
}

const SIZES = [
  { name: 'at 1440 by 900', width: 1440, height: 900, phone: false },
  { name: 'at 1366 by 768', width: 1366, height: 768, phone: false },
  { name: 'at 1920 by 1080', width: 1920, height: 1080, phone: false },
  { name: 'on a phone held upright', width: 390, height: 844, phone: true },
  { name: 'on a phone held sideways', width: 844, height: 390, phone: true }
];

for (const [language, named] of Object.entries(LANGUAGES) as [Language, string][]) {
  const words = WORDS[language];
  // A box holds the same words in light and dark, so one language checks both, and light the rest.
  const schemes = language === 'zh-Hans' ? (['light', 'dark'] as const) : (['light'] as const);
  for (const size of SIZES) {
    for (const scheme of schemes) {
      test(`the screen in ${named}, ${size.name} in ${scheme}, keeps its text in its boxes`, async ({
        page
      }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.emulateMedia({ colorScheme: scheme });
        if (size.phone) await phoneBrowser(page);
        await fakeGamepad(page);
        await page.goto(`/${language}`);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(page.locator('#landing-title')).toBeVisible();
        await checked(page, 'the landing');

        await connect(page);
        await checked(page, 'a pad');

        // The first "?", a popover on a computer and a sheet on a phone.
        await page.locator('[data-explain]').first().click();
        const explanation = page.locator('dialog[open]').last();
        await expect(explanation).toBeVisible();
        await checked(page, 'a "?"');
        await page.keyboard.press('Escape');

        if (size.phone) {
          // The phone's menu, with the pad's details in it.
          await page.getByRole('button', { name: words.menu, exact: true }).first().click();
          await expect(page.getByRole('tab', { name: words.tab_raw })).toBeVisible();
          await checked(page, 'the menu');
          await page.getByRole('tab', { name: words.tab_raw }).click();
          await checked(page, 'the menu, raw');
        } else {
          await page.getByRole('button', { name: words.tab_raw, exact: true }).click();
          await checked(page, 'the raw tab');
          await page.getByRole('button', { name: words.toolbar_games, exact: true }).click();
          await checked(page, 'the games menu');
        }
      });
    }
  }
}

/** The games, whose dialogs are 3D, and so run among the games' tests (playwright.config.ts). */
const GAMES = ['tests_fighting', 'tests_dodge', 'tests_shooter', 'tests_racing'] as const;

/** Each dialog in a language, by its name, and how it opens. */
const dialogsIn = (language: Language): [string, (page: Page) => Promise<void>][] => {
  const words = WORDS[language];
  return [
    ['About', (page) => page.goto(`/${language}/about`).then(() => undefined)],
    ['Privacy', (page) => page.goto(`/${language}/privacy`).then(() => undefined)],
    [
      'Feedback',
      async (page) => {
        await page.goto(`/${language}`);
        await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
        // In the status bar, or on a phone among the links of the top bar's menu.
        const bar = page.getByRole('contentinfo').getByRole('button', { name: words.feedback });
        if (await bar.isVisible()) {
          await bar.click();
        } else {
          await page.getByRole('button', { name: words.menu, exact: true }).click();
          await page
            .locator('.phone-settings .links')
            .getByRole('button', { name: words.feedback, exact: true })
            .click();
        }
      }
    ],
    ...GAMES.map(
      (game) =>
        [
          words[game],
          async (page: Page) => {
            await page.goto(`/${language}`);
            await connect(page);
            const trigger = page.getByRole('button', { name: words.toolbar_games, exact: true });
            if (await trigger.isVisible()) {
              await trigger.click();
            } else {
              await page.getByRole('button', { name: words.menu, exact: true }).click();
              const settingsTab = page.getByRole('tab', { name: words.settings, exact: true });
              if (await settingsTab.isVisible()) await settingsTab.click();
              await page
                .locator('.phone-settings .links')
                .getByRole('button', { name: words.toolbar_games, exact: true })
                .click();
            }
            await page.getByRole('button', { name: words[game] }).click();
          }
        ] as [string, (page: Page) => Promise<void>]
    )
  ];
};

for (const [language, named] of Object.entries(LANGUAGES) as [Language, string][]) {
  const games = GAMES.map((game) => WORDS[language][game]);
  for (const size of [SIZES[0], SIZES[3]]) {
    for (const [name, open] of dialogsIn(language)) {
      const tag = games.includes(name) ? ' @games' : '';
      test(`${name} in ${named}, ${size.name}, keeps its text in its boxes${tag}`, async ({
        page
      }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        if (size.phone) await phoneBrowser(page);
        await fakeGamepad(page);
        await open(page);
        await expect(page.locator('dialog[open]').first()).toBeVisible();
        // A game's dialog opens once its chunk is in, and lays its readings out as it starts.
        await page.waitForTimeout(500);
        await checked(page, name);
      });
    }
  }
}

test("Help's frame in Chinese takes Help's own language, and sends back to the Chinese tester", async ({
  page
}) => {
  await page.goto('/zh-Hans/help/sticks');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  const main = page.locator('main');
  await expect(main).not.toHaveAttribute('lang');
  await expect(main.locator('.untranslated')).toHaveCount(0);
  await expect(main.locator('h1').first()).toHaveText(HELP.help_sticks_title);
  await expect(page.locator('nav.help-nav').first()).not.toHaveAttribute('lang');
  await expect(page.locator('header.top nav.site-nav a').first()).toHaveAttribute(
    'href',
    /zh-Hans$/
  );
});

test("Help on Traditional Chinese's pages is Simplified Chinese's, under a line saying so", async ({
  page
}) => {
  const help: Record<string, string> = JSON.parse(
    readFileSync(new URL('../messages/help/zh-Hant.json', import.meta.url), 'utf8')
  );
  await page.goto('/zh-Hant/help/sticks');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  const main = page.locator('main');
  await expect(main).toHaveAttribute('lang', 'zh-Hans');
  await expect(main.locator('.untranslated')).toHaveText(
    help.help_untranslated.replace('{language}', '簡體中文')
  );
  await expect(main.locator('h1').first()).toHaveText(HELP.help_sticks_title);
  await expect(page.locator('nav.help-nav').first()).toHaveAttribute('lang', 'zh-Hans');
  await expect(page.locator('header.top nav.site-nav a').first()).toHaveAttribute(
    'href',
    /zh-Hant$/
  );
  await checked(page, 'Help in Traditional Chinese');
});

test("Help on Japanese's pages is English's, under a line saying so", async ({ page }) => {
  const help: Record<string, string> = JSON.parse(
    readFileSync(new URL('../messages/help/ja.json', import.meta.url), 'utf8')
  );
  const english = helpPages()['/help/sticks'];
  await page.goto('/ja/help/sticks');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page).toHaveTitle(english.title);
  const main = page.locator('main');
  await expect(main).toHaveAttribute('lang', 'en');
  await expect(main.locator('.untranslated')).toHaveText(
    help.help_untranslated.replace('{language}', '英語')
  );
  await expect(page.locator('nav.help-nav').first()).toHaveAttribute('lang', 'en');
  await expect(page.locator('header.top nav.site-nav a').first()).toHaveAttribute('href', /ja$/);
  await checked(page, 'Help in Japanese');
});

for (const size of [SIZES[0], SIZES[3]]) {
  test(`every page of Help in Chinese, ${size.name}, keeps its text in its boxes`, async ({
    page
  }) => {
    test.slow();
    await page.setViewportSize({ width: size.width, height: size.height });
    if (size.phone) await phoneBrowser(page);
    for (const path of Object.keys(helpPages('zh-Hans'))) {
      await page.goto(`/zh-Hans${path}`);
      await expect(page.locator('main h1').first()).toBeVisible();
      await checked(page, path);
    }
  });
}
