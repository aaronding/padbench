import { expect, test, type Page } from '@playwright/test';

// The DualSense and the DualShock 4 drawn as themselves, and the PlayStation stage they and every
// pad presenting as one get (docs/plan.md, Controller drawings, The stage and Pad tools): no
// Layout for a pad drawn as itself, Light and Triggers in its tools, which open the stage's light
// panel and the trigger test in the stick circles' place, and the columns beside the drawing,
// under it where they do not fit, and under it on a phone.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1, as a trigger is. */
  pull(index: number, value: number): void;
}

type Fakes = { fakePads: FakePads };

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
/** What a DualShock 4 reports, and every pad presenting its second ids, the Tarantula Pro's PS4
 * mode among them. */
const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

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
}

const tools = (page: Page) => page.locator('#stage .pad-tools');
const tool = (page: Page, name: string) => tools(page).getByRole('button', { name, exact: true });
const drawing = (page: Page) => page.locator('#stage .pad-drawing');
const column = (page: Page, trigger: string) =>
  page.locator(`#stage [data-trigger-column="${trigger}"]`);

test('a DualSense is drawn as itself, with no Layout, and Light and Triggers open its panels', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'dualsense');
  await expect(tool(page, 'Layout')).toHaveCount(0);

  // A trigger column on each side, its meter in place of the one on the drawing: L2 on the left.
  await expect(page.locator('#stage .meters')).toHaveCount(0);
  const l2 = column(page, 'left_trigger');
  const r2 = column(page, 'right_trigger');
  await expect(l2.locator('.label')).toHaveText('L2');
  const [left, pad, right] = await Promise.all(
    [l2, page.locator('#stage .live-pad'), r2].map(async (part) => (await part.boundingBox())!)
  );
  expect(left.x + left.width).toBeLessThanOrEqual(pad.x + 1);
  expect(right.x).toBeGreaterThanOrEqual(pad.x + pad.width - 1);
  // Pulled half way, the meter fills half way, and the trigger on the drawing with it.
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(6, 0.5));
  await expect(l2.locator('[data-meter]')).toHaveCSS('--value', '0.5');
  await expect(l2.locator('.value')).toHaveText('50%');
  await expect(drawing(page).locator('[data-control="left_trigger"]')).toHaveCSS('--value', '0.5');

  // Light opens the light panel between the stick circles, and closes it again.
  const light = tool(page, 'Light');
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-light-panel]')).toHaveCount(0);
  await light.click();
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  const panel = page.locator('[data-light-panel]');
  await expect(panel.getByRole('heading', { name: 'Light' })).toBeVisible();
  await expect(panel).toContainText('Player lights');
  await expect(panel.locator('[data-panel-source]')).toHaveText(
    "WebHID can set this pad's lights."
  );
  await expect(panel.getByRole('button', { name: 'Use WebHID' })).toBeVisible();
  await light.click();
  await expect(panel).toHaveCount(0);

  // Triggers opens the trigger test in the stick circles' place, which through the Gamepad API
  // is one note across the row, rather than one for each trigger, saying what can set the effects.
  const triggers = tool(page, 'Triggers');
  await triggers.click();
  await expect(triggers).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(0);
  const note = page.getByRole('group', { name: 'Triggers', exact: true });
  await expect(note.locator('[data-panel-source]')).toHaveText(
    "WebHID can set the triggers' effects."
  );
  await expect(note.getByRole('button', { name: 'Use WebHID' })).toBeVisible();
  await expect(page.locator('#stage [data-panel-source]')).toHaveCount(1);
  for (const name of ['L2', 'R2']) {
    await expect(page.getByRole('group', { name, exact: true })).toHaveCount(0);
  }
  // The Controller tab no longer says why there is no light test: Light is in the tools.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await expect(page.locator('article.controller [data-no-light]')).toHaveCount(0);
});

test('a pad presenting as a DualShock 4 is drawn as one, until it is answered as another pad', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, DS4);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'dualshock-4');
  await expect(tool(page, 'Layout')).toHaveCount(0);
  await expect(tool(page, 'Light')).toBeVisible();
  // Its triggers have no motors: no Triggers, and narrower columns with the meter alone.
  await expect(tool(page, 'Triggers')).toHaveCount(0);
  await expect(column(page, 'left_trigger')).toHaveClass(/narrow/);
  // No notice that it may be drawn wrong: "Which pad is this?" under its name asks instead.
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);

  // Answered as the Tarantula Pro in its PS4 mode: its own drawing, and Layout back, on the
  // same stage, since it still presents as a DualShock 4.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await page
    .locator('[data-question="which-pad"] button[data-model="gamesir-tarantula-pro"]')
    .click();
  await expect(drawing(page)).not.toHaveAttribute('data-skin');
  await expect(drawing(page)).toHaveAttribute('data-layout', 'pad');
  await expect(tool(page, 'Layout')).toBeVisible();
  await expect(tool(page, 'Light')).toBeVisible();
  await expect(column(page, 'right_trigger')).toBeVisible();
});

test('the trigger columns lie under the drawing where they do not fit beside it, and on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 1300 });
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await expect(page.locator('#stage')).toHaveClass(/\bunder\b/);
  const below = async () => {
    const pad = (await page.locator('#stage .live-pad').boundingBox())!;
    const meter = (await column(page, 'left_trigger').boundingBox())!;
    return meter.y >= pad.y + pad.height - 1;
  };
  expect(await below()).toBe(true);
  await expect(column(page, 'left_trigger')).toHaveClass(/lying/);

  // On a phone too, with the trigger test in one panel under them, and the light panel under it.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(column(page, 'left_trigger')).toHaveClass(/lying/);
  expect(await below()).toBe(true);
  await tool(page, 'Triggers').click();
  await tool(page, 'Light').click();
  const trigger = (await page.locator('#stage .trigger-panel').boundingBox())!;
  const light = (await page.locator('[data-light-panel]').boundingBox())!;
  expect(light.y).toBeGreaterThan(trigger.y);
  // The screen keeps no page scroll at that width, as it does for every pad.
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
  });
  expect(overflow).toEqual([0, 0]);
});

/** In the page, the colours parts of the drawing are filled with, each beside the token it should
 * be, and the darkest of `parts`' fills by its luminance, all as the browser paints them, in
 * sRGB, read back through a canvas. */
function colours(
  page: Page,
  pairs: [selector: string, token: string][],
  parts: string
): Promise<{ pairs: [number[], number[]][]; darkest: number }> {
  return page.evaluate(
    ([pairs, parts]) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const g = canvas.getContext('2d', { willReadFrequently: true })!;
      const paint = (colour: string) => {
        g.clearRect(0, 0, 1, 1);
        g.fillStyle = colour;
        g.fillRect(0, 0, 1, 1);
        return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const probe = document.createElement('span');
      document.body.append(probe);
      const filled = pairs.map(([selector, token]): [number[], number[]] => {
        probe.style.color = `var(${token})`;
        const part = document.querySelector(selector)!;
        return [paint(getComputedStyle(part).fill), paint(getComputedStyle(probe).color)];
      });
      probe.remove();
      const fills = [...document.querySelectorAll(parts)].map(
        (part) => getComputedStyle(part).fill
      );
      return {
        pairs: filled,
        darkest: Math.min(
          ...fills.filter((fill) => fill !== 'none').map((fill) => luminance(paint(fill)))
        )
      };
    },
    [pairs, parts] as const
  );
}

test('the DualSense and the DualShock 4 follow the mode as every drawing does, with no black parts', async ({
  page
}) => {
  await fakeGamepads(page);
  const bodies: number[][] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [id, skin] of [
      [DUALSENSE, 'dualsense'],
      [DS4, 'dualshock-4']
    ] as const) {
      await connect(page, id);
      await expect(drawing(page)).toHaveAttribute('data-skin', skin);
      await expect(drawing(page).locator('.core')).toHaveCount(0);
      // Its body and buttons are the --pad-* tokens', as on every drawing.
      const { pairs, darkest } = await colours(
        page,
        [
          ['#stage .pad-drawing .body', '--pad-body'],
          ['#stage .pad-drawing [data-control="south"] .cap', '--pad-button'],
          ['#stage .pad-drawing [data-control="touchpad"] .cap', '--pad-button']
        ],
        '#stage .pad-drawing :is(.body, .cap, .well, .socket, .bezel, .hole, .player, .dish)'
      );
      for (const [fill, token] of pairs) expect(fill).toEqual(token);
      bodies.push(pairs[0][0]);
      // In light mode nothing on it is black, nor near it: every part is lighter than mid grey.
      if (colorScheme === 'light') expect(darkest).toBeGreaterThan(0.2);
    }
  }
  // Light in light mode and dark in dark mode, so it follows the mode.
  expect(bodies[0]).not.toEqual(bodies[2]);
});

test('every other pad keeps the shared stage, with Layout and no Light', async ({ page }) => {
  await fakeGamepads(page);
  await connect(page, XBOX);
  await expect(drawing(page)).not.toHaveAttribute('data-skin');
  await expect(tool(page, 'Layout')).toBeVisible();
  await expect(tool(page, 'Light')).toHaveCount(0);
  await expect(page.locator('#stage [data-trigger-column]')).toHaveCount(0);
  await expect(page.locator('#stage .meters')).toHaveCount(1);
});
