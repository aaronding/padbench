import { expect, test } from '@playwright/test';

const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

// The mode follows the system until one is chosen in the bottom bar, and a chosen one is on the
// page before its first paint, from static/mode.js.

/** The mode's buttons, in the bottom bar. */
function modes(page: import('@playwright/test').Page) {
  return page.getByRole('contentinfo').getByRole('group', { name: 'Mode' });
}
test('the mode follows the system on Auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(modes(page).getByRole('button', { name: 'Auto' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  const dark = await background(page);
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await background(page)).not.toBe(dark);
});

test('a chosen mode is kept, and applied before the page runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  // The buttons do nothing until the page has run, as the status bar says.
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const light = await background(page);
  await modes(page).getByRole('button', { name: 'Dark' }).click();
  await expect(modes(page).getByRole('button', { name: 'Dark' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  const dark = await background(page);
  expect(dark).not.toBe(light);

  // With the page's own script blocked, only static/mode.js can have set it.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('dark');
  expect(await background(page)).toBe(dark);
  await page.unroute('**/_app/**/*.js');

  await page.reload();
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await modes(page).getByRole('button', { name: 'Auto' }).click();
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  expect(await background(page)).toBe(light);
});

test("the mode and High contrast chosen in one page reach padbench's others open beside it", async ({
  page,
  context
}) => {
  // The tester and Help side by side, as Help opens on the website, in a tab of its own, and in
  // the app, in a window of its own.
  await page.goto('/');
  const help = await context.newPage();
  await help.goto('/help');
  // Each page once it has run, so that its buttons work and its own picker follows the other's
  // choice. Help's pages have no status bar to say when, but SvelteKit adds its announcer then.
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(help.locator('#svelte-announcer')).toBeAttached();
  const helpBar = help.getByRole('banner');
  await modes(page).getByRole('button', { name: 'Dark' }).click();
  await expect(help.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(
    helpBar.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Dark' })
  ).toHaveAttribute('aria-pressed', 'true');
  await helpBar.getByRole('button', { name: 'High contrast' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'contrast');
  await expect(
    page.getByRole('contentinfo').getByRole('button', { name: 'High contrast' })
  ).toHaveAttribute('aria-pressed', 'true');
  // Back to Auto and the Default skin, each page follows the system again.
  await modes(page).getByRole('button', { name: 'Auto' }).click();
  await helpBar.getByRole('button', { name: 'High contrast' }).click();
  await expect(help.locator('html')).not.toHaveAttribute('data-mode');
  await expect(page.locator('html')).not.toHaveAttribute('data-skin');
  await expect(
    helpBar.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Auto' })
  ).toHaveAttribute('aria-pressed', 'true');
});

/** Samples the landing's demo for three seconds, its face buttons', d-pad's and middle buttons'
 * fills and its Buttons tiles' fills, and returns the first few colours that cannot be the
 * mode's: out of any gamut, or one only the other mode shows, a white or light cap or tile in dark
 * mode, a dark one in light mode. */
function wrongColours(dark: boolean): Promise<string[]> {
  const toLinear = (c: number) =>
    (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  /** A computed colour, rgb() or oklab(), as OKLab's lightness and its a and b, and its alpha. */
  const oklab = (colour: string): [number, number, number, number] => {
    const n = (colour.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
    if (colour.startsWith('oklab')) return [n[0], n[1], n[2], n[3] ?? 1];
    const [r, g, b] = n.slice(0, 3).map(toLinear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      n[3] ?? 1
    ];
  };
  return new Promise((resolve) => {
    const caps = document.querySelectorAll('[data-empty-pad] [data-control] .cap');
    const tiles = document.querySelectorAll('[data-tiles-waiting] .presses i');
    const wrong = new Set<string>();
    const end = performance.now() + 3000;
    const sample = () => {
      for (const [parts, read, light] of [
        [caps, 'fill', 0.97],
        [tiles, 'backgroundColor', 0.93]
      ] as const) {
        for (const part of parts) {
          const colour = getComputedStyle(part)[read];
          const [lightness, a, b, alpha] = oklab(colour);
          if (alpha < 0.5) continue;
          const gamut = Math.abs(a) > 0.4 || Math.abs(b) > 0.4 || lightness > 1.001;
          if (gamut || (dark ? lightness > light : lightness < 0.5)) wrong.add(colour);
        }
      }
      if (performance.now() < end) setTimeout(sample, 30);
      else resolve([...wrong].slice(0, 5));
    };
    sample();
  });
}

test("the landing's demo takes on a mode chosen while it plays", async ({ page }) => {
  // A browser works out a colour a keyframe names once (docs/plan.md, Mode and skins): named any
  // other way than through a registered colour, a press under way as the mode changes shows
  // colours out of any gamut from then on, and the presses after it show the other mode's.
  for (const [from, to] of [
    ['Light', 'Dark'],
    ['Dark', 'Light']
  ] as const) {
    await page.goto('/');
    await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
    await modes(page).getByRole('button', { name: from }).click();
    await page.reload();
    await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
    // Into the demo's first round, the face buttons pressing, before the d-pad's.
    await page.waitForTimeout(700);
    await modes(page).getByRole('button', { name: to }).click();
    expect(await page.evaluate(wrongColours, to === 'Dark')).toEqual([]);
  }
});

test('the top bar shows the logo and the name as the heading', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('PadBench');
  await expect(heading.locator('svg')).toHaveCount(2);
});
