import { expect, test, type Page } from '@playwright/test';

// The Switch Pro Controller drawn as itself, and Nintendo's stage it and every pad presenting as
// one get (docs/plan.md, Controller drawings, The stage and Pad tools), through the Gamepad API:
// no Layout, ZL and ZR as buttons with no meter, Light and Vibrate in its tools, never pressed
// there, which sets neither. What Light and Vibrate open is in webhid.test.ts.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1. */
  pull(index: number, value: number): void;
}
type Fakes = { fakePads: FakePads };

const PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';

/** Fakes the Gamepad API in the page, with four slots of standard pads with 17 buttons. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    (window as unknown as Fakes).fakePads = {
      connect(slot, id) {
        const pad = {
          id,
          index: slot,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        };
        slots[slot] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      pull(index, value) {
        const pad = slots[0] as { buttons: unknown[]; timestamp: number };
        pad.buttons[index] = { pressed: value > 0.5, touched: value > 0, value };
        pad.timestamp = performance.now();
      }
    };
  });
}

/** Opens the tester, and plugs in a pad once the page reads pads and knows the models. */
async function connect(page: Page, id: string): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(0, id), id);
  // A pad is drawn once the tester's later parts are in, which the page loads once it has painted
  // (docs/plan.md, Performance); until then the stage keeps the empty pad's outline.
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
}

const tools = (page: Page) => page.locator('#stage .pad-tools');
const tool = (page: Page, name: string) => tools(page).getByRole('button', { name, exact: true });
const drawing = (page: Page) => page.locator('#stage .pad-drawing');

test('a Switch Pro Controller is drawn as itself, with no Layout, and Light and Vibrate in its tools', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, PRO);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'switch-pro');
  await expect(tool(page, 'Layout')).toHaveCount(0);
  // ZL and ZR only click: no meters, and pulled, ZL lights on the drawing as a button does.
  await expect(page.locator('#stage [data-meter]')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(6, 1));
  await expect(drawing(page).locator('[data-control="left_trigger"]')).toHaveClass(/pressed/);
  // Through the Gamepad API, which sets neither, Light and Vibrate are not pressed, and no panel
  // shows: the stick circles keep their row.
  for (const name of ['Light', 'Vibrate']) {
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(page.locator('[data-light-panel], [data-motor-card]')).toHaveCount(0);
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  // The Controller tab names no light test it lacks, times ZL's press as a button's, and shows
  // no bar for it in the Sticks tab.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const tab = page.locator('article.controller');
  await expect(tab.locator('[data-no-light]')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(6, 0));
  await expect(tab.locator('li[data-control="left_trigger"] [data-shortest]')).not.toHaveText('');
  await page.getByRole('tab', { name: 'Sticks', exact: true }).click();
  await expect(tab.locator('[data-axis="left_trigger"]')).toHaveCount(0);
});

test("a pad presenting as a Switch Pro Controller keeps Nintendo's stage when answered as another", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, PRO);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'switch-pro');
  // Answered as GameSir's G7 Pro 8K in its Switch mode: its own drawing and Layout back, and the
  // same stage, since it still presents as a Switch Pro Controller.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await page.locator('[data-question="which-pad"] button[data-model="gamesir-g7-pro-8k"]').click();
  await expect(drawing(page)).not.toHaveAttribute('data-skin');
  await expect(tool(page, 'Layout')).toBeVisible();
  await expect(tool(page, 'Vibrate')).toBeVisible();
});

test('a Switch Pro Controller fits a phone, with its tools as icons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeGamepads(page);
  await connect(page, PRO);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'switch-pro');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(tool(page, 'Vibrate')).toBeVisible();
});
