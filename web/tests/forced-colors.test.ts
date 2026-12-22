import { expect, test, type Page } from '@playwright/test';

// Forced colours, as Windows' contrast themes set them (docs/plan.md, Accessibility): the page
// drops its own colours for the system's, so nothing may be told by colour alone. A pressed
// control is marked in the system's Highlight, in the drawing and the Buttons grid, where it
// also says "pressed" in words; the chosen mode is highlighted; and the cards, whose outlines are
// drawn backgrounds the system drops, get real borders.

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

async function fakePad(page: Page): Promise<void> {
  await page.addInitScript((id) => {
    const pad = {
      id,
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      // A new array each call, as every browser gives.
      value: () => [...slots]
    });
    (window as unknown as { press(down: boolean): void }).press = (down) => {
      pad.buttons[0] = { pressed: down, touched: down, value: down ? 1 : 0 };
      pad.timestamp = performance.now();
    };
    (window as unknown as { plug(): void }).plug = () => {
      slots[0] = pad;
      const event = new Event('gamepadconnected');
      Object.defineProperty(event, 'gamepad', { value: pad });
      window.dispatchEvent(event);
    };
  }, DUALSENSE);
}

/** A system colour as the page resolves it. */
function system(page: Page, colour: string): Promise<string> {
  return page.evaluate((colour) => {
    const probe = document.createElement('span');
    probe.style.cssText = `forced-color-adjust: none; color: ${colour}`;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, colour);
}

test('in forced colours, pressed and chosen things are highlighted, and cards keep an edge', async ({
  page
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await fakePad(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { plug(): void }).plug());
  const highlight = await system(page, 'Highlight');

  await page.evaluate(() => (window as unknown as { press(down: boolean): void }).press(true));
  // The Buttons card: the tile in Highlight, and "pressed" in words.
  const tile = page.locator('#stage ul.buttons li[data-control="south"]');
  await expect(tile).toHaveAttribute('data-pressed', 'true');
  await expect(tile).toHaveCSS('background-color', highlight);
  await expect(tile).toContainText(/pressed/i);
  // The drawing: the pressed button filled in Highlight.
  const cap = page.locator('.stage .live-pad [data-control="south"].pressed .cap').first();
  await expect(cap).toHaveCSS('fill', highlight);

  // The chosen source segment, in the pad tools, is highlighted too.
  const api = page.locator('#stage').getByRole('button', { name: 'Gamepad API' });
  await expect(api).toHaveAttribute('aria-pressed', 'true');
  await expect(api).toHaveCSS('background-color', highlight);

  // A card keeps an edge, its drawn outline dropped with the backgrounds: one never selected, as
  // the selected one's edge is thicker.
  const buttons = page.locator('[data-tile="buttons"]');
  await expect(buttons).toHaveCSS('border-top-width', '1px');
  await expect(buttons).toHaveCSS('border-top-style', 'solid');
});
