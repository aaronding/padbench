import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { NOT_DETECTED, WHERE_TOOLS_WORK } from '../src/lib/help/entries';
import { HELP_MARK } from '../src/lib/ui/screen/window';
import { HELP, helpPages } from './help-words';

// Help (docs/plan.md, Help center), against the built site: its home leads to the questions and
// the questions to the articles; every part an article lists is a heading on it, so a link to the
// part opens there; the navigation marks the page shown; the page comes before the navigation in
// the document, and no article is wider than a phone; the ways back to the tester, the logo and
// Open the tester; and search engines are free to list every page. On the website the tester's
// links into Help open it in a new tab: Help in the status bar and More, and the landing's, for a
// controller that doesn't show; the Controller tab's, under what it lists, screen.test.ts checks.
// In the app, against a fake host, they open Help's own window instead, which starts no source, is
// laid out as the app is from its first paint, and whose way back brings the tester's window
// forward. The tests find the articles from Help's navigation and its words from its messages, so
// whatever its articles say, and however they are arranged, the tests hold.

/** What a fake host recorded of the commands the page invoked, each with its arguments. */
type Invoked = { invoked: [string, Record<string, unknown>][] };

/** A fake of the app's host, in the page, which records every command the page invokes and
 * answers its window's title bar. Its engine has `pad`, a pad's declaration from the samples, at
 * rest, when one is given, and otherwise never answers. `help` marks the page as the host marks
 * Help's own window, and otherwise it is the tester's. */
async function fakeHost(
  page: Page,
  { help = false, pad }: { help?: boolean; pad?: Record<string, unknown> } = {}
): Promise<void> {
  await page.addInitScript(
    ([help, pad, mark]) => {
      type Callback = (data: unknown) => void;
      const callbacks = new Map<number, Callback>();
      let nextId = 1;
      const invoked: Invoked['invoked'] = [];
      (window as unknown as Invoked).invoked = invoked;
      if (help) Object.assign(window, { [mark]: true });
      // The engine's clock runs far from the page's, as a real one does.
      const now = () => Math.round(performance.now() * 1000) + 5_000_000_000;
      let channel: number | undefined;
      let index = 0;
      let seq = 1;
      const send = (message: Record<string, unknown>) => {
        const delivered = { message: JSON.stringify({ ...message, seq: seq++ }), index: index++ };
        if (channel !== undefined) callbacks.get(channel)?.(delivered);
      };
      (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
        transformCallback(callback: Callback) {
          callbacks.set(nextId, callback);
          return nextId++;
        },
        unregisterCallback(id: number) {
          callbacks.delete(id);
        },
        async invoke(cmd: string, args: Record<string, unknown>) {
          invoked.push([cmd, args]);
          if (cmd === 'window_maximized') return false;
          if (!cmd.startsWith('engine_')) return null;
          // With no pad, the engine never answers, so the page waits for it.
          if (!pad) return new Promise(() => {});
          if (cmd === 'engine_attach') {
            channel = (args.channel as { id: number }).id;
            index = 0;
            const { req } = args;
            const at = { held: [], axes: (pad.axes as unknown[]).map(() => 0) };
            setTimeout(() => {
              const hello = {
                session: 'e2e00001',
                protocol: '0.1',
                engine: '0.1.0',
                keyboard: false
              };
              send({ type: 'hello', req, ...hello, t: now() });
              send({ ...pad, id: 1, t: now() - 10, n: 0, stream: 'thinned', state: at });
              send({ type: 'ack', req, ok: true, code: 'ok' });
            });
            return null;
          }
          const { type, req } = args.command as { type: string; req: number };
          setTimeout(() =>
            send(
              type === 'clock'
                ? { type: 'clock', req, t: now() }
                : { type: 'ack', req, ok: true, code: 'ok' }
            )
          );
          return null;
        }
      };
    },
    [help, pad ?? null, HELP_MARK] as const
  );
}

/** The commands the page invoked, as `command` or `command argument`, leaving out the title
 * bar's asking whether the window is maximised. */
function invoked(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (window as unknown as Invoked).invoked
      .filter(([command]) => command !== 'window_maximized')
      .map(([command, args]) =>
        [command, ...Object.values(args ?? {}).filter((arg) => typeof arg === 'string')].join(' ')
      )
  );
}

/** Waits, in the app, for the page's scripts to have run. Its title bar's window buttons are
 * there from the first paint, before them, so being shown says nothing; once they run, the
 * buttons ask the host whether the window is maximised. */
async function ran(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as Invoked).invoked.some(([command]) => command === 'window_maximized')
      )
    )
    .toBe(true);
}

/** The engine's declaration of an XInput pad, from the samples. */
function xinputPad(): Record<string, unknown> {
  const devices = new URL('../../shared/protocol/messages/devices.jsonl', import.meta.url);
  return readFileSync(devices, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === 4);
}

/** Every article's address, in the navigation's order. */
async function articles(page: Page): Promise<string[]> {
  await page.goto('/help');
  return page
    .getByRole('navigation', { name: HELP.help_topics })
    .getByRole('link')
    .evaluateAll((links) =>
      links
        .map((link) => (link as HTMLAnchorElement).pathname)
        .filter((path) => path !== '/help/faq')
    );
}

test("Help's home leads to the questions, and the questions to the articles", async ({ page }) => {
  await page.goto('/help');
  await expect(page).toHaveTitle(HELP.help_page_title);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('PadBench');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(HELP.help_title);

  // Each question the home shows opens the questions at its answer.
  const asked = page
    .getByRole('region', { name: HELP.help_faq_title, exact: true })
    .getByRole('listitem');
  const questions = await asked.getByRole('link').allTextContents();
  expect(questions.length).toBeGreaterThan(0);
  for (const [i, question] of questions.entries()) {
    await page.goto('/help');
    await asked.getByRole('link').nth(i).click();
    await expect(page).toHaveURL(/\/help\/faq#[a-z0-9-]+$/);
    const id = new URL(page.url()).hash.slice(1);
    await expect(page.locator(`main h3[id="${id}"]`)).toHaveText(question.trim());
    await expect(page.locator(`main h3[id="${id}"]`)).toBeInViewport();
  }

  // Each question's Read more into Help opens its article, at the part it names.
  await page.goto('/help/faq');
  const more = await page
    .locator('main section a[href*="/help/"]')
    .evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).pathname + (link as HTMLAnchorElement).hash)
    );
  expect(more.length).toBeGreaterThan(0);
  for (const [i, where] of more.entries()) {
    await page.goto('/help/faq');
    await page.locator('main section a[href*="/help/"]').nth(i).click();
    const [path, anchor] = where.split('#');
    await expect(page).toHaveURL(new RegExp(`${where}$`));
    await expect(page).toHaveTitle(helpPages()[path].title);
    if (anchor) await expect(page.locator(`main h3[id="${anchor}"]`)).toBeInViewport();
  }
});

test('every part an article lists is a heading on it, and the navigation marks it', async ({
  page
}) => {
  const paths = await articles(page);
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: HELP.help_topics });
    const current = await nav
      .locator('[aria-current="page"]')
      .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname));
    expect(current, path).toEqual([path]);
    const contents = page.getByRole('navigation', { name: HELP.help_on_this_page });
    const parts = await contents
      .getByRole('link')
      .evaluateAll((links) =>
        links.map((link) => [link.getAttribute('href')!, link.textContent!.trim()] as const)
      );
    expect(parts.length, path).toBeGreaterThan(0);
    for (const [href, words] of parts) {
      const heading = page.locator(`h3[id="${href.slice(1)}"]`);
      await expect(heading, `${path}${href}`).toHaveText(words);
    }
  }
});

test('the questions are each their own part, and the navigation marks them when shown', async ({
  page
}) => {
  const [article] = await articles(page);
  await page.goto(article);
  const nav = page.getByRole('navigation', { name: HELP.help_topics });
  const questions = nav.getByRole('link', { name: HELP.help_faq_title, exact: true });
  await expect(questions).not.toHaveAttribute('aria-current');
  // They open the first section, before its articles.
  await expect(nav.getByRole('link').first()).toHaveText(HELP.help_faq_title);
  await expect(nav.getByRole('list').first().getByRole('link').first()).toHaveText(
    HELP.help_faq_title
  );

  await questions.click();
  await expect(page).toHaveURL(/\/help\/faq$/);
  await expect(questions).toHaveAttribute('aria-current', 'page');
  const headings = page.locator('main h3');
  expect(await headings.count()).toBeGreaterThan(5);
  const ids = await headings.evaluateAll((all) => all.map((heading) => heading.id));
  expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
});

test('the page comes first, beside the navigation, which a phone keeps in its menu', async ({
  page
}) => {
  const [first, second] = await articles(page);
  await page.goto(first);
  // Until the page has run, its menu button does nothing. Help's pages have no status bar to say
  // when it has, but SvelteKit adds its announcer then.
  await expect(page.locator('#svelte-announcer')).toBeAttached();
  const main = page.getByRole('main');
  const nav = page.getByRole('navigation', { name: HELP.help_topics });
  const top = page.getByRole('banner');
  const opens = top.getByRole('button', { name: HELP.help_menu, exact: true });
  // First in the document, so it is what is read and reached first.
  expect(
    await main.evaluate((element) =>
      Boolean(
        element.compareDocumentPosition(document.querySelector('.help-nav')!) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )
    )
  ).toBe(true);
  const wide = [(await main.boundingBox())!, (await nav.boundingBox())!];
  expect(wide[1].x + wide[1].width).toBeLessThanOrEqual(wide[0].x + 1);
  await expect(opens).toBeHidden();

  // On a phone the top bar is one row: the logo alone, Help and the way back as icons, still
  // named for screen readers, and the menu button. The tree and the settings are in the menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav).toBeHidden();
  await expect(top.getByRole('group', { name: 'Mode' })).toBeHidden();
  await expect(top.getByRole('heading', { level: 1 })).toHaveText('PadBench');
  expect((await top.getByRole('heading', { level: 1 }).boundingBox())!.width).toBeLessThan(40);
  await expect(top.getByRole('link', { name: HELP.help_title, exact: true })).toBeVisible();
  await expect(top.getByRole('link', { name: HELP.help_open_tester })).toBeVisible();
  expect((await top.locator('.row').boundingBox())!.height).toBeLessThanOrEqual(57);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const menu = page.getByRole('dialog', { name: HELP.help_menu });
  const inMenu = menu.getByRole('navigation', { name: HELP.help_topics });
  await opens.click();
  await expect(menu).toBeVisible();
  await expect(opens).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('group', { name: 'Mode' })).toBeVisible();
  await expect(menu.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await expect(inMenu.locator('[aria-current="page"]')).toHaveCount(1);
  // Back closes it, staying on the page; so do Escape, back on the menu button, and a press beside
  // the panel.
  await page.goBack();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  await opens.click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(opens).toBeFocused();
  await expect(opens).toHaveAttribute('aria-expanded', 'false');
  await opens.click();
  await page.mouse.click(10, 400);
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  // Choosing a page opens it, and closes the menu; Back returns to the page it was opened on.
  await opens.click();
  await inMenu.locator(`a[href$="${second}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${second}$`));
  await expect(menu).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  await expect(menu).toBeHidden();
  // Choosing the page shown only closes the menu.
  await opens.click();
  await inMenu.locator('[aria-current="page"]').click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${first}$`));

  // Wide enough again, an open menu closes, and the tree is beside the page.
  await opens.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(menu).toBeHidden();
  await expect(nav).toBeVisible();
});

test('no article is wider than a phone', async ({ page }) => {
  const paths = await articles(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of paths) {
    await page.goto(path);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, path).toBeLessThanOrEqual(390);
    // Nor any table in it, so none hides a column off to the side.
    const tables = await page
      .locator('main table')
      .evaluateAll((all) =>
        all.map((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth)
      );
    expect(
      tables.filter((overflow) => overflow > 0),
      path
    ).toEqual([]);
  }
});

test('on the website, Help is a page: its settings in the top bar, as wide as the tree and the text, and its tree staying', async ({
  page
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const [article] = await articles(page);
  await page.goto(article);
  const top = page.getByRole('banner');
  const foot = page.getByRole('contentinfo');
  await expect(top.getByRole('group', { name: 'Mode' })).toBeVisible();
  await expect(top.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await expect(foot).toContainText(HELP.help_copyright);
  await expect(foot.getByRole('link', { name: HELP.help_title, exact: true })).toHaveCount(0);
  await expect(foot.getByRole('group', { name: 'Mode' })).toHaveCount(0);
  // Neither bar spans the window; each reaches a little past the page between them on either
  // side, and the page is the tree beside the article's text, with nothing to spare beyond the
  // text.
  const body = (await page.locator('.help .body').boundingBox())!;
  for (const bar of [top, foot]) {
    const row = (await bar.locator('.row').boundingBox())!;
    expect(row.width).toBeLessThan(1600);
    expect(Math.abs(body.x - row.x - 32)).toBeLessThanOrEqual(1);
    expect(Math.abs(row.width - body.width - 64)).toBeLessThanOrEqual(1);
  }
  // No title in the tree wraps: each sets on one line.
  const wrapped = await page
    .locator('.nav .help-nav')
    .locator('a, .section')
    .evaluateAll((all) =>
      all
        .filter((item) => {
          const words = document.createRange();
          words.selectNodeContents(item);
          return new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size > 1;
        })
        .map((item) => item.textContent!.trim())
    );
  expect(wrapped).toEqual([]);
  const [text, column] = [
    (await page.locator('main article').boundingBox())!,
    (await page.getByRole('main').boundingBox())!
  ];
  expect(Math.abs(column.x + column.width - body.x - body.width)).toBeLessThanOrEqual(1);
  expect(column.x + column.width - (text.x + text.width)).toBeLessThanOrEqual(29);
  // The footer's words are at its end, under the way back to the tester.
  const [about, tester] = [
    (await foot.getByRole('link', { name: 'About', exact: true }).boundingBox())!,
    (await top.getByRole('link', { name: HELP.help_open_tester }).boundingBox())!
  ];
  expect(Math.abs(about.x + about.width - (tester.x + tester.width))).toBeLessThanOrEqual(1);
  // The tree, and the rule beside it, start level with the article, clear of the top bar, and
  // stay in view as the page scrolls past them, as far from the window's top.
  const nav = page.getByRole('navigation', { name: HELP.help_topics });
  const [tree, bar] = [(await nav.boundingBox())!, (await top.boundingBox())!];
  expect(Math.abs(tree.y - text.y)).toBeLessThanOrEqual(1);
  expect(tree.y - (bar.y + bar.height)).toBeGreaterThan(16);
  // Scrolled past where it stays, and short of where the page's end would take it up again.
  await page.evaluate(() => window.scrollTo(0, 300));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect(
    Math.abs((await nav.boundingBox())!.y - (tree.y - (bar.y + bar.height)))
  ).toBeLessThanOrEqual(1);
  await expect(nav).toBeInViewport();
  // The page scrolls as one, the footer at its end.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(foot).toBeInViewport();
});

test("in the app, Help's window is laid out as the app is: the bars stay, and the page scrolls between them", async ({
  page
}) => {
  await fakeHost(page, { help: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  const [article] = await articles(page);
  await page.goto(article);
  const top = page.getByRole('banner');
  const bar = page.getByRole('contentinfo');
  // The top bar is the window's title bar, with the window's buttons, and drags the window.
  await expect(top.getByRole('button', { name: 'Minimise' })).toBeVisible();
  await ran(page);
  const [spacer, row] = [
    (await top.locator('.spacer').boundingBox())!,
    (await top.locator('.row').boundingBox())!
  ];
  await page.mouse.move(spacer.x + spacer.width / 2, row.y + row.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  expect(await invoked(page)).toContain('window_control start_dragging');
  // The settings are in the bottom bar, as in the tester's.
  await expect(bar.getByRole('group', { name: 'Mode' })).toBeVisible();
  await expect(top.getByRole('group', { name: 'Mode' })).toHaveCount(0);
  // The window does not scroll; the page between the bars does, beside the tree, and the bars and
  // the tree stay.
  const nav = page.getByRole('navigation', { name: HELP.help_topics });
  const before = [
    (await top.boundingBox())!,
    (await bar.boundingBox())!,
    (await nav.boundingBox())!
  ];
  expect(before[1].y + before[1].height).toBeLessThanOrEqual(720 + 1);
  const main = page.getByRole('main');
  await main.evaluate((element) => element.scrollBy(0, 600));
  expect(await main.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const after = [
    (await top.boundingBox())!,
    (await bar.boundingBox())!,
    (await nav.boundingBox())!
  ];
  expect(after.map((box) => box.y)).toEqual(before.map((box) => box.y));
  // The tree and the page beside it fill the window from edge to edge, so the page's scroll bar is
  // at the window's right edge.
  const [tree, column] = [
    (await page.locator('.help .nav').boundingBox())!,
    (await main.boundingBox())!
  ];
  expect(tree.x).toBe(0);
  expect(Math.round(column.x + column.width)).toBe(1280);
  // Another page starts at its top.
  await nav.getByRole('link').last().click();
  await expect(page.locator('main h2')).toBeVisible();
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(0);
});

test("Help's window is laid out as the app is from its first paint, before its scripts run", async ({
  page
}) => {
  await fakeHost(page, { help: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  // With the page's own scripts kept out, only the prerendered page and static/mode.js lay it out.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.goto(WHERE_TOOLS_WORK.split('#')[0]);
  const top = page.getByRole('banner');
  await expect(top.getByRole('button', { name: 'Minimise' })).toBeVisible();
  await expect(top.getByRole('group', { name: 'Mode' })).toBeHidden();
  await expect(page.getByRole('contentinfo').getByRole('group', { name: 'Mode' })).toBeVisible();
  await expect(page.getByText(HELP.help_copyright)).toBeHidden();
  // The window itself does not scroll; the page between the bars does.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(720);
});

test("an article's words for the website, or for the app, show only there, from the first paint", async ({
  page
}) => {
  await page.goto('/help');
  const article = await page
    .getByRole('navigation', { name: HELP.help_topics })
    .getByRole('link', { name: HELP.help_windows_app_title, exact: true })
    .getAttribute('href');
  const [web, app] = [
    page.getByText(HELP.help_windows_app_lead, { exact: true }),
    page.getByText(HELP.help_windows_app_lead_app, { exact: true })
  ];
  // With the page's own scripts kept out, only the prerendered page and static/mode.js decide.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.goto(article!);
  await expect(web).toBeVisible();
  await expect(app).toBeHidden();
  await fakeHost(page, { help: true });
  await page.goto(article!);
  await expect(app).toBeVisible();
  await expect(web).toBeHidden();
});

test("Help's window reads no pad, its title bar works its own window, and its way back brings the tester's forward", async ({
  page
}) => {
  await fakeHost(page, { help: true });
  const [article] = await articles(page);
  await page.goto(article);
  const top = page.getByRole('banner');
  // Once the page has run, its title bar works its window: the window's buttons, and a right click
  // on its empty space, which opens the window's menu.
  await ran(page);
  await top.getByRole('button', { name: 'Minimise' }).click();
  await top.getByRole('button', { name: 'Maximise' }).click();
  await top.getByRole('button', { name: 'Close', exact: true }).click();
  const [spacer, row] = [
    (await top.locator('.spacer').boundingBox())!,
    (await top.locator('.row').boundingBox())!
  ];
  await page.mouse.click(spacer.x + spacer.width / 2, row.y + row.height / 2, { button: 'right' });
  // Open the tester and the logo bring the tester's window forward, and Help's stays as it was.
  await top.getByRole('link', { name: HELP.help_open_tester }).click();
  await top.getByRole('heading', { level: 1 }).getByRole('link', { name: 'PadBench' }).click();
  await expect
    .poll(() => invoked(page))
    .toEqual([
      'window_control minimize',
      'window_control toggle_maximize',
      'window_control close',
      'window_control show_menu',
      'tester_show',
      'tester_show'
    ]);
  await expect(page).toHaveURL(new RegExp(`${article}$`));
  await expect(page.getByRole('navigation', { name: HELP.help_topics })).toBeVisible();
  // No source started, so the page never asked for the engine.
  expect((await invoked(page)).filter((command) => command.startsWith('engine_'))).toEqual([]);
});

test("Help's window opens at the part its address names, and keeps to Help: Privacy opens over its page", async ({
  page
}) => {
  await fakeHost(page, { help: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  // Laid out as the app is, the page scrolls between the bars, and the part is in view there.
  const [path, part] = WHERE_TOOLS_WORK.split('#');
  await page.goto(WHERE_TOOLS_WORK);
  await ran(page);
  await expect(page.locator(`main h3[id="${part}"]`)).toBeInViewport();
  await expect(page).toHaveURL(new RegExp(`${path}#${part}$`));

  // Help's home leads to Privacy, which opens over it, as in the bottom bar, rather than the
  // tester opening in Help's window.
  await page.goto('/help');
  await ran(page);
  await page.getByRole('link', { name: HELP.help_privacy_more }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toBeVisible();
  await expect(page).toHaveURL(/\/help$/);
  await page.keyboard.press('Escape');
  await expect(privacy).toBeHidden();
  await expect(page).toHaveURL(/\/help$/);
  expect(await invoked(page)).toEqual([]);
});

test("in the app, the tester's links into Help open Help's own window, and the tester stays", async ({
  page
}) => {
  await fakeHost(page, { pad: xinputPad() });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const status = page.locator('footer.status');
  await expect(status).toHaveAttribute('data-engine', 'live');
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
  const opened = async () =>
    (await invoked(page)).filter((command) => command.startsWith('help_open'));

  // Help in the status bar, at Help's home.
  await status.getByRole('link', { name: HELP.help_title, exact: true }).click();
  await expect.poll(opened).toEqual(['help_open /help']);
  // What works where, under what the Controller tab lists, at its table.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await page.locator('[data-what-works-where]').click();
  await expect.poll(opened).toEqual(['help_open /help', `help_open ${WHERE_TOOLS_WORK}`]);
  // Help in More, on a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.phone-tabs').getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: HELP.help_title, exact: true }).click();
  await expect
    .poll(opened)
    .toEqual(['help_open /help', `help_open ${WHERE_TOOLS_WORK}`, 'help_open /help']);

  // The tester stays as it was, in its window, still reading its pad; nothing opened beside it.
  await expect(page).toHaveURL(/\/$/);
  await expect(status).toHaveAttribute('data-engine', 'live');
  expect(page.context().pages()).toHaveLength(1);
});

test("the tester's window never shows Help: a page of Help there opens in Help's window, and the tester comes back", async ({
  page
}) => {
  await fakeHost(page);
  await page.goto(WHERE_TOOLS_WORK);
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('PadBench · Gamepad tester');
  expect((await invoked(page)).filter((command) => command.startsWith('help_open'))).toEqual([
    `help_open ${WHERE_TOOLS_WORK}`
  ]);
});

test('About and Privacy open over Help, and Back or Escape closes them there', async ({ page }) => {
  const [article] = await articles(page);
  await page.goto(article);
  // Until the page has run, the browser follows the links itself, to /about and /privacy. Help's
  // pages have no status bar to say when it has, but SvelteKit adds its announcer then.
  await expect(page.locator('#svelte-announcer')).toBeAttached();
  const foot = page.getByRole('contentinfo');
  const here = new RegExp(`${article}$`);
  await foot.getByRole('link', { name: 'About', exact: true }).click();
  const about = page.getByRole('dialog', { name: 'About PadBench' });
  await expect(about).toBeVisible();
  await expect(page).toHaveURL(here);
  await page.goBack();
  await expect(about).toBeHidden();
  await expect(page).toHaveURL(here);
  await foot.getByRole('link', { name: 'Privacy', exact: true }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy' });
  await expect(privacy).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(privacy).toBeHidden();
  await expect(page).toHaveURL(here);
  await expect(page.getByRole('navigation', { name: HELP.help_topics })).toBeVisible();
});

test('Help leads back to the tester, by Open the tester and by the logo', async ({ page }) => {
  await page.goto('/help');
  await page.getByRole('link', { name: HELP.help_open_tester }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('PadBench · Gamepad tester');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  // The logo and name, the page's heading, are one link to the tester too.
  await page.goto('/help/faq');
  const logo = page.getByRole('heading', { level: 1 }).getByRole('link', { name: 'PadBench' });
  await logo.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('PadBench · Gamepad tester');
});

test("the tester's status bar, and More on a phone, open Help in a new tab", async ({
  page,
  context
}) => {
  const status = page.locator('footer.status');
  const link = status.getByRole('link', { name: HELP.help_title, exact: true });
  await page.goto('/');
  await expect(status).toHaveAttribute('data-gamepad', 'live');
  await expect(link).toHaveAttribute('target', '_blank');
  const [help] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await expect(help).toHaveURL(/\/help$/);
  await expect(help).toHaveTitle(HELP.help_page_title);
  await help.close();
  // The tester stays as it was, still reading.
  await expect(page).toHaveURL(/\/$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(status).toHaveAttribute('data-gamepad', 'live');
  await page.locator('.phone-tabs').getByRole('button', { name: 'More' }).click();
  // Open recording is one of the debugging details, which this page has not shown.
  await expect(page.getByRole('button', { name: 'Open recording' })).toHaveCount(0);
  const item = page.getByRole('button', { name: HELP.help_title, exact: true });
  const [opened] = await Promise.all([context.waitForEvent('page'), item.click()]);
  await expect(opened).toHaveURL(/\/help$/);
  await expect(page).toHaveURL(/\/$/);
});

test("the landing leads a controller that doesn't show to Help's article on it", async ({
  page,
  context
}) => {
  await page.goto('/');
  const missing = page
    .locator('#stage [data-landing]')
    .getByRole('link', { name: 'Not showing up?' });
  await expect(missing).toHaveAttribute('target', '_blank');
  const [help] = await Promise.all([context.waitForEvent('page'), missing.click()]);
  await expect(help).toHaveURL(new RegExp(`${NOT_DETECTED}$`));
  await expect(help).toHaveTitle(helpPages()[NOT_DETECTED].title);
  await expect(page).toHaveURL(/\/$/);
});

test("in the app, the landing's link opens Help's window at the article, and the tester stays", async ({
  page
}) => {
  await fakeHost(page);
  await page.goto('/');
  await ran(page);
  await page
    .locator('#stage [data-landing]')
    .getByRole('link', { name: 'Not showing up?' })
    .click();
  await expect
    .poll(async () => (await invoked(page)).filter((command) => command.startsWith('help_open')))
    .toEqual([`help_open ${NOT_DETECTED}`]);
  await expect(page).toHaveURL(/\/$/);
  expect(page.context().pages()).toHaveLength(1);
});

test("Known issues lists each pad's issues under its name, each with where it holds", async ({
  page
}) => {
  await page.goto('/help/known-issues');
  const pad = page.locator('main h3[id="sony-dualsense"]');
  await expect(pad).toHaveText(HELP.help_known_issues_sony_dualsense);
  const issues = page.locator('main [data-issue]');
  expect(await issues.count()).toBeGreaterThan(0);
  for (const issue of await issues.all()) {
    await expect(issue.locator('p').first()).not.toBeEmpty();
    await expect(issue.locator('p.where')).toHaveText(/^On .+, in .+, over .+\. .+\.$/);
  }
});

test("What works where marks the reader's own system and browser, and in the app none", async ({
  page
}) => {
  const [path] = WHERE_TOOLS_WORK.split('#');
  const yours = HELP.help_compatibility_yours;

  /** What each table marks Yours, read on a phone's screen in a browser saying it is `agent`: a
   * computer's row by its system and browser, a phone's by its system, a column by its heading. */
  async function marked(agent: string, touchPoints: number): Promise<string[][]> {
    const reader = await page.context().newPage();
    await reader.addInitScript(
      ([agent, touchPoints]) => {
        Object.defineProperty(navigator, 'userAgent', { get: () => agent });
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => touchPoints });
      },
      [agent, touchPoints] as const
    );
    await reader.setViewportSize({ width: 390, height: 844 });
    await reader.goto(path);
    const tags = reader.locator('main table').getByText(yours, { exact: true });
    await expect(tags.first()).toBeVisible();
    // A marked column is tinted all the way down.
    const features = reader.getByRole('table', { name: HELP.help_compatibility_features });
    await expect(features.locator('td.yours')).toHaveCount(
      (await features.locator('thead th.yours').count()) *
        (await features.locator('tbody tr').count())
    );
    const marks = await reader.locator('main table').evaluateAll((tables, yours) => {
      const name = (cell: Element | null) => {
        const words = cell?.cloneNode(true) as Element | undefined;
        words?.querySelectorAll('span').forEach((tag) => tag.textContent === yours && tag.remove());
        return words?.textContent?.trim() ?? '';
      };
      return tables.map((table) =>
        [...table.querySelectorAll('th')]
          .filter((cell) => [...cell.children].some((tag) => tag.textContent === yours))
          .map((cell) =>
            cell.scope === 'col'
              ? name(cell)
              : `${name(cell.closest('tbody')!.querySelector('th[scope="rowgroup"]'))} ${name(cell)}`.trim()
          )
      );
    }, yours);
    // The mark widens no table past its box.
    const overflow = await reader
      .locator('main table')
      .evaluateAll((all) =>
        all.map((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth)
      );
    expect(overflow.filter((by) => by > 0)).toEqual([]);
    await reader.close();
    return marks;
  }

  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  expect(await marked(`${mac} Gecko/20100101 Firefox/143.0`, 0), 'Firefox on a Mac').toEqual([
    [`${HELP.help_compatibility_os_macos} ${HELP.help_compatibility_firefox}`],
    [],
    [HELP.help_compatibility_firefox]
  ]);
  expect(
    await marked(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
      10
    ),
    'Edge on Windows'
  ).toEqual([
    [`${HELP.help_compatibility_os_windows} ${HELP.help_compatibility_chromium}`],
    [],
    [HELP.help_compatibility_chrome_edge]
  ]);
  // An iPad says it is a Mac, but a Mac has no touch screen.
  expect(
    await marked(`${mac} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15`, 5),
    'Safari on an iPad'
  ).toEqual([[], [HELP.help_compatibility_os_ios], [HELP.help_compatibility_os_ios]]);
  expect(
    await marked(
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
      5
    ),
    'Chrome on Android'
  ).toEqual([[], [HELP.help_compatibility_os_android], [HELP.help_compatibility_os_android]]);

  // On the website the page says what the mark is, and that nothing is sent; in the app, whose
  // pads the app reads itself, neither the mark nor the note shows.
  const note = page.getByText(HELP.help_compatibility_yours_note);
  await page.goto(path);
  await expect(note).toBeVisible();
  await fakeHost(page, { help: true });
  await page.goto(path);
  await ran(page);
  await expect(note).toBeHidden();
  await expect(page.locator('main').getByText(yours, { exact: true })).toHaveCount(0);
});

test('search engines are free to list every page of Help, which the sitemap names', async ({
  page
}) => {
  const paths = ['/help', '/help/faq', ...(await articles(page))];
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  for (const path of paths) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).not.toMatch(/<meta name="robots" content="noindex"/);
    expect(sitemap, path).toContain(`<loc>https://padbench.com${path}</loc>`);
  }
});
