import { expect, test, type Page } from '@playwright/test';

// The skins (docs/plan.md, Mode and skins): High contrast turns on and stays for the next visit,
// before the first paint, and every skin is readable in both modes: text at 4.5:1 against what
// it sits on, and other UI at 3:1, scroll bars' thumbs among it.

/** Each token as the browser paints it, in sRGB, read back through a canvas. */
async function colours(page: Page, tokens: string[]): Promise<Record<string, number[]>> {
  return page.evaluate((tokens) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const probe = document.createElement('span');
    document.body.append(probe);
    const out: Record<string, number[]> = {};
    for (const token of tokens) {
      probe.style.color = `var(${token})`;
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = getComputedStyle(probe).color;
      g.fillRect(0, 0, 1, 1);
      out[token] = [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    }
    probe.remove();
    return out;
  }, tokens);
}

/** WCAG's contrast ratio between two sRGB colours. */
function contrast(a: number[], b: number[]): number {
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text on what it sits on, at 4.5:1. */
const TEXT: [string, string][] = [
  ['--text', '--bg'],
  ['--text', '--surface'],
  ['--text', '--surface-raised'],
  ['--text-muted', '--surface'],
  ['--text-muted', '--bg'],
  ['--accent-text', '--surface'],
  ['--accent-text', '--bg'],
  ['--extra-text', '--surface'],
  ['--extra-text', '--extra-soft'],
  ['--on-accent', '--accent-fill'],
  ['--on-accent', '--fill-start'],
  ['--on-accent', '--fill-end'],
  ['--good', '--surface'],
  ['--warn', '--surface'],
  ['--bad', '--surface'],
  ['--pad-label', '--pad-button'],
  ['--pad-lit-label', '--pad-lit']
];

/** Other UI, at 3:1: edges, scroll bars' thumbs, the accent's marks and focus rings. */
const UI: [string, string][] = [
  ['--border', '--surface'],
  ['--border', '--bg'],
  ['--accent', '--surface'],
  ['--accent', '--bg'],
  ['--extra', '--surface'],
  ['--extra', '--bg'],
  ['--focus', '--surface']
];

for (const skin of ['default', 'contrast'] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the ${skin} skin is readable in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      if (skin === 'contrast') {
        await page.addInitScript(() => localStorage.setItem('padbench.skin', 'contrast'));
      }
      await page.goto('/');
      const tokens = [...new Set([...TEXT, ...UI].flat())];
      const c = await colours(page, tokens);
      const failures: string[] = [];
      for (const [pairs, least] of [
        [TEXT, 4.5],
        [UI, 3]
      ] as const) {
        for (const [fore, back] of pairs) {
          const ratio = contrast(c[fore], c[back]);
          if (ratio < least) failures.push(`${fore} on ${back}: ${ratio.toFixed(2)}`);
        }
      }
      expect(failures).toEqual([]);
    });
  }
}

test('High contrast turns on from the bottom bar, and is there before the next first paint', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  const toggle = page.getByRole('contentinfo').getByRole('button', { name: 'High contrast' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'contrast');

  // With the page's own script blocked, only static/mode.js can have put it there.
  await page.route('**/_app/**/*.js', (route) => route.abort());
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'contrast');
  await page.unroute('**/_app/**/*.js');
  await page.reload();
  // Once the page runs, the toggle shows the saved choice, and turns it off.
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.locator('html')).not.toHaveAttribute('data-skin', 'contrast');
});

test('controls have cut corners, a segment row is cut as one, and tabs stay square', async ({
  page
}) => {
  // A standard pad, listed once the page asks it to connect, so the details' tabs can show.
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    Object.assign(window, {
      connectPad() {
        const pad = {
          id: 'Gamepad (STANDARD GAMEPAD Vendor: abcd Product: 1234)',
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
  });
  await page.goto('/');
  // Each corner's cut, the start of the top and the end of the bottom, which every browser
  // draws alike: the control clipped to its shape, its cut edges drawn in its border's line.
  const corners = (locator: import('@playwright/test').Locator) =>
    locator.evaluate((el) => {
      const style = getComputedStyle(el);
      if (style.clipPath === 'none') return ['none'];
      return ['--cut-start', '--cut-end'].map((name) => style.getPropertyValue(name).trim());
    });
  const bar = page.getByRole('contentinfo');
  expect(
    await corners(page.getByRole('button', { name: 'Add a controller through WebHID…' }))
  ).toEqual(['6px', '6px']);
  expect(await corners(bar.getByRole('button', { name: 'High contrast' }))).toEqual(['3px', '3px']);
  // The mode: slim segments, cut as one group at its outer corners, as every row of segments is.
  const mode = bar.getByRole('group', { name: 'Mode' }).getByRole('button');
  expect(await corners(mode.first())).toEqual(['4px', '0px']);
  expect(await corners(mode.nth(1))).toEqual(['0px', '0px']);
  expect(await corners(mode.last())).toEqual(['0px', '4px']);
  // Lines of text stay square: the bar's links, and once a pad shows, the details' tabs.
  expect(await corners(bar.getByRole('button', { name: 'Feedback' }))).toEqual(['0px', '0px']);
  await expect(bar).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  expect(await corners(page.getByRole('tab', { name: 'Controller' }))).toEqual(['0px', '0px']);
  // A row of segments, as the pad's source is, is cut as one, at its outer corners. Labels' three
  // under Layout show a middle one square too.
  const source = page.getByRole('group', { name: 'Read through' }).getByRole('button');
  expect(await corners(source.first())).toEqual(['6px', '0px']);
  expect(await corners(source.last())).toEqual(['0px', '6px']);
  await page.locator('#stage').getByRole('button', { name: 'Layout' }).first().click();
  const labels = page.getByRole('group', { name: 'Labels' }).getByRole('button');
  expect(await corners(labels.nth(1))).toEqual(['0px', '0px']);
});
