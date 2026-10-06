import { expect, test, type Page } from '@playwright/test';

// The scroll bars (docs/plan.md, Styling): on Windows the browser's own, drawn in padbench's look,
// 10 pixels thick wherever a page scrolls; on a Mac, and every other system, the system's own.
// Playwright's Chromium hides scroll bars, which then take no room at all, so this file shows
// them; the colours are skins.test.ts's to check.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

/** Has the page see itself on a system, as `navigator.platform` names one, as static/mode.js
 * reads it. */
async function on(page: Page, platform: string): Promise<void> {
  await page.addInitScript(
    (platform) => Object.defineProperty(Navigator.prototype, 'platform', { get: () => platform }),
    platform
  );
}

/** How wide Help's scroll bars are: its page's, which scrolls as one on the website, and its
 * tree's, taller than the window, inside the rule beside it. */
async function helpBars(page: Page): Promise<number[]> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/help/compatibility');
  return page.evaluate(() => {
    const tree = document.querySelector<HTMLElement>('.help .nav .help-nav')!;
    const rule = parseFloat(getComputedStyle(tree).borderInlineEndWidth);
    return [
      innerWidth - document.documentElement.clientWidth,
      tree.offsetWidth - tree.clientWidth - rule
    ];
  });
}

test("on Windows the scroll bars are padbench's own, thinner than Windows' own", async ({
  page,
  browserName
}) => {
  test.skip(browserName === 'firefox', 'Firefox draws a thin bar of its own width');
  await on(page, 'Win32');
  expect(await helpBars(page)).toEqual([10, 10]);
});

test("on a Mac, and every other system, the scroll bars are the system's own", async ({
  page,
  context
}) => {
  // The system's own, as a page with no styles of its own, this one while still blank, draws them.
  const system = await page.evaluate(() => {
    const box = document.createElement('div');
    box.style.cssText = 'overflow: scroll; inline-size: 50px; block-size: 50px';
    document.body.append(box);
    return box.offsetWidth - box.clientWidth;
  });
  for (const platform of ['MacIntel', 'iPhone', 'Linux x86_64']) {
    const other = await context.newPage();
    await on(other, platform);
    expect(await helpBars(other), platform).toEqual([system, system]);
    await other.close();
  }
});
