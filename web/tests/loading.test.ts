import { expect, test, type Page, type Route } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELP } from './help-words';

// What the home page loads before its first paint, in English and Simplified Chinese, and what
// after it (docs/plan.md, Performance): the landing's own files, within the load budget, and the
// tester's later parts, what only a pad shows and the dialogs, About and Privacy among them, which
// the page loads once it has painted, whatever pads connect.

const BUILD = fileURLToPath(new URL('../build/', import.meta.url));

/** The most the home page's HTML and the styles and scripts it names may come to, gzipped. */
const BUDGET = 172 * 1024;

/** The most the fonts it preloads may come to: Space Grotesk's Latin letters, a compressed file
 * already, which the headline is set in. A language in another script preloads none. */
const FONT_BUDGET = 24 * 1024;

/** The home pages held to the budget: English's and Simplified Chinese's, which most visitors
 * read. The other languages', with fewer readers, are left out. */
const HOMES = ['index.html', 'zh-Hans.html'];

/** Every file under /_app/immutable/ the home page names: the styles its first paint waits on,
 * and the scripts it preloads and starts with. */
function named(html: string): Set<string> {
  return new Set(
    [...html.matchAll(/["'](?:\.\/)?(_app\/immutable\/[^"']+)["']/g)].map(([, f]) => f)
  );
}

test("what English's and Simplified Chinese's home pages load before they paint stays within the budget", () => {
  for (const home of HOMES) {
    const html = readFileSync(`${BUILD}${home}`);
    const fonts = [...named(html.toString())].filter((file) => file.endsWith('.woff2'));
    const files = [
      ...[...named(html.toString())].filter((file) => !fonts.includes(file)),
      ...[...html.toString().matchAll(/<script src="\.\/([^"]+)"/g)].map(([, file]) => file)
    ];
    const fontSizes = fonts.map((file) => readFileSync(`${BUILD}${file}`).length);
    expect(fonts.length, home).toBeLessThanOrEqual(1);
    expect(
      fontSizes.reduce((a, b) => a + b, 0),
      home
    ).toBeLessThanOrEqual(FONT_BUDGET);
    const sizes = Object.fromEntries(
      files.map((file) => [file, gzipSync(readFileSync(`${BUILD}${file}`), { level: 9 }).length])
    );
    const total =
      gzipSync(html, { level: 9 }).length + Object.values(sizes).reduce((a, b) => a + b);
    expect(total, `${home}: ${JSON.stringify(sizes, null, 2)}`).toBeLessThanOrEqual(BUDGET);
    // None of it is the later parts'.
    expect(files.filter((file) => file.includes('later-parts'))).toEqual([]);
  }
});

/** A page's HTML and every file under /_app/immutable/ it names, as one text. */
function firstPaint(page: string): string {
  const html = readFileSync(`${BUILD}${page}`, 'utf8');
  return [html, ...[...named(html)].map((file) => readFileSync(`${BUILD}${file}`, 'utf8'))].join();
}

test("nothing of Help comes with the home page's first paint (docs/plan.md, Help center)", () => {
  // Help's sentences, each by its start, long enough to be its own, and in plain ASCII, which the
  // build writes as it is.
  const sentences = Object.entries(HELP)
    .filter(([key]) => key !== '$schema')
    .map(([, text]) => text.slice(0, 50))
    .filter((start) => start.length === 50 && /^[\x20-\x7e]+$/.test(start));
  expect(sentences.length).toBeGreaterThan(10);
  // Help's own pages carry most of them, so the check finds them where they are, whatever the
  // articles say.
  const help = ['help.html', ...readdirSync(`${BUILD}help`).map((file) => `help/${file}`)]
    .filter((page) => page.endsWith('.html'))
    .map(firstPaint)
    .join();
  expect(sentences.filter((sentence) => help.includes(sentence)).length).toBeGreaterThan(
    sentences.length / 2
  );
  const home = firstPaint('index.html');
  expect(sentences.filter((sentence) => home.includes(sentence))).toEqual([]);
});

/** Every file under /_app/immutable/ a page loads, then or later: those its HTML names, and those
 * each script among them imports, by its address relative to the script. */
function everything(page: string): string[] {
  // A page in a folder names them from its parent, as ../_app/immutable/.
  const html = readFileSync(`${BUILD}${page}`, 'utf8');
  const queue = [...html.matchAll(/["'](?:\.\.?\/)*(_app\/immutable\/[^"']+)["']/g)].map(
    ([, file]) => file
  );
  const seen = new Set<string>();
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.js')) continue;
    const script = readFileSync(`${BUILD}${file}`, 'utf8');
    for (const [, imported] of script.matchAll(/["'`](\.\.?\/[^"'`]+\.(?:js|css))["'`]/g)) {
      queue.push(posix.join(posix.dirname(file), imported));
    }
  }
  return [...seen];
}

test("English's pages carry none of another language's words (docs/plan.md, Translations from day one)", () => {
  // A Chinese character or a Japanese kana, in any file an English page loads: what it shows first,
  // the later parts, each game and every page of Help; and Chinese's and Japanese's home pages,
  // which are built apart, have them.
  const chinese = /[\u3040-\u30ff\u3400-\u9fff]/;
  const TRADITIONAL = '繁體（台灣正體）';
  const english = ['index.html', 'about.html', 'privacy.html', 'help.html', 'help/sticks.html'];
  for (const page of english) {
    const files = everything(page).filter((file) => /\.(js|css)$/.test(file));
    expect(files.length, page).toBeGreaterThan(10);
    // But the language picker's full name for Traditional Chinese, which its open list shows.
    const found = files.filter((file) =>
      chinese.test(readFileSync(`${BUILD}${file}`, 'utf8').replaceAll(TRADITIONAL, ''))
    );
    expect(found, page).toEqual([]);
    // The language picker names each language in itself, marked as that language.
    const html = readFileSync(`${BUILD}${page}`, 'utf8').replace(
      /<(\w+)[^>]*\slang="(?!en")[^"]*"[^>]*>[^<]*<\/\1>/g,
      ''
    );
    expect(chinese.test(html), page).toBe(false);
  }
  for (const page of ['zh-Hans.html', 'ja.html']) {
    const home = everything(page).filter((file) => file.endsWith('.js'));
    expect(home.some((file) => chinese.test(readFileSync(`${BUILD}${file}`, 'utf8')))).toBe(true);
  }
});

/** Fakes the Gamepad API in the page, with one pad to plug in. */
async function fakeGamepad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = {
      id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    let connected = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null, null, null, null]
    });
    (window as unknown as { plugIn: () => void }).plugIn = () => {
      connected = true;
      // GamepadEvent needs a real Gamepad, so the event is a plain one carrying the fake.
      const event = new Event('gamepadconnected');
      Object.defineProperty(event, 'gamepad', { value: pad });
      window.dispatchEvent(event);
    };
  });
}

test('the later parts load once the page has painted, and a pad that comes first waits for them', async ({
  page
}) => {
  // Every file the home page does not name is held back until let go, the later parts among them,
  // which are known by their styles' name: the build runs their scripts only once those are in.
  const first = named(readFileSync(`${BUILD}index.html`, 'utf8'));
  const held: Route[] = [];
  let letGo = false;
  await page.route('**/_app/immutable/**', (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (letGo || first.has(file) || file.includes('/workers/')) void route.continue();
    else held.push(route);
  });
  const later = () =>
    held.some((route) => /\/later-parts\.[\w-]+\.css$/.test(route.request().url()));
  await fakeGamepad(page);

  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('[data-landing]')).toBeVisible();
  // With no pad yet, the page has asked for them.
  await expect.poll(later).toBe(true);

  await page.evaluate(() => (window as unknown as { plugIn: () => void }).plugIn());
  await expect(page.locator('[data-landing]')).toHaveCount(0);
  await expect(page.locator('#stage')).toContainText("Getting the controller's view ready…");

  letGo = true;
  for (const route of held.splice(0)) await route.continue();
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
  await expect(page.locator('#stage .pad-drawing')).toBeVisible();
  await expect(page.locator('#stage')).not.toContainText("Getting the controller's view ready…");
});

test('each game loads only as its dialog first opens @games', async ({ page }) => {
  // A game is known by its styles' name, which the build takes from its dialog.
  const requested: string[] = [];
  page.on('request', (request) => requested.push(new URL(request.url()).pathname));
  const asked = (game: string) =>
    requested.some((path) => new RegExp(`/${game}\\.[\\w-]+\\.css$`).test(path));
  await fakeGamepad(page);

  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { plugIn: () => void }).plugIn());
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
  expect(asked('FightingTestDialog')).toBe(false);
  expect(asked('DodgeTestDialog')).toBe(false);
  expect(asked('ShooterTestDialog')).toBe(false);
  expect(asked('RacingTestDialog')).toBe(false);

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: /^Fighting game/ }).click();
  await expect(page.getByRole('dialog', { name: 'Fighting-game test' })).toBeVisible();
  expect(asked('FightingTestDialog')).toBe(true);
  expect(asked('DodgeTestDialog')).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Fighting-game test' })).toBeHidden();

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: "Shoot 'em up", exact: true }).click();
  await expect(page.getByRole('dialog', { name: "Shoot 'em up test" })).toBeVisible();
  expect(asked('DodgeTestDialog')).toBe(true);
  // The first-person shooter, which brings Three.js with it, has still not loaded.
  expect(asked('ShooterTestDialog')).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: "Shoot 'em up test" })).toBeHidden();

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'First-person shooter', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'First-person shooter test' })).toBeVisible();
  expect(asked('ShooterTestDialog')).toBe(true);
  // The racing test shares Three.js with it, and is a chunk of its own all the same.
  expect(asked('RacingTestDialog')).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'First-person shooter test' })).toBeHidden();

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Racing', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Racing test' })).toBeVisible();
  expect(asked('RacingTestDialog')).toBe(true);
});
