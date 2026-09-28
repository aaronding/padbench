import { expect, test, type Page } from '@playwright/test';

// The screen's frame (docs/plan.md, The screen): the controller tabs, "+N" and All, choosing
// the controller pressed, the toolbar's layout and label set, the three widths with no page
// scroll, and in the app the window's own title bar.

interface FakePads {
  /** Plugs in a pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Presses or releases a button of the pad in `slot`. */
  press(slot: number, index: number, down: boolean): void;
}

type Fakes = { fakePads: FakePads };

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

/** Fakes the Gamepad API in the page, with four slots of standard pads with 17 buttons. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => slots
    });
    type Pad = { buttons: unknown[]; timestamp: number };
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
      press(slot, index, down) {
        const pad = slots[slot] as Pad;
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp++;
      }
    };
  });
}

async function connect(page: Page, ids: string[]): Promise<void> {
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(
    (ids) => ids.forEach((id, slot) => (window as unknown as Fakes).fakePads.connect(slot, id)),
    ids
  );
}

function press(page: Page, slot: number, index: number, down: boolean) {
  return page.evaluate(
    ([slot, index, down]) =>
      (window as unknown as Fakes).fakePads.press(slot as number, index as number, down as boolean),
    [slot, index, down]
  );
}

/** Waits until the page has polled the Gamepad API again, so a press and its release are both
 * seen. */
async function afterPoll(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}

/** The controller tabs in the top bar, "+N" and All among them. */
function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
}

/** The chosen controller's name, from its details. */
function chosen(page: Page) {
  return page.locator('article.controller h2');
}

test('each controller has a tab that chooses it, and its lamp lights while it is held', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);

  await expect(tabs(page)).toHaveText([
    /^1 DualSense Wireless Controller/,
    /^2 XInput controller/,
    '+',
    'All 2'
  ]);
  await expect(tabs(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');

  // Pressing the other pad lights its lamp, without choosing it.
  const lamp = tabs(page).nth(1).locator('.lamp');
  await expect(lamp).not.toHaveClass(/\bon\b/);
  await press(page, 1, 0, true);
  await expect(lamp).toHaveClass(/\bon\b/);
  await press(page, 1, 0, false);
  await expect(lamp).not.toHaveClass(/\bon\b/);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');

  await tabs(page).nth(1).click();
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen(page)).toHaveText('XInput controller');
});

test('"+N" holds the controllers that do not fit, and chooses the one pressed', async ({
  page
}) => {
  // Below 75em two tabs fit.
  await page.setViewportSize({ width: 1024, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX, XBOX]);

  const more = page.getByRole('button', { name: '1 more controllers' });
  await expect(more).toHaveText('+1');
  await more.click();
  const menu = page.locator('.menu:visible');
  // After the controllers that do not fit: choosing the one pressed, and, since Chromium has
  // WebHID, adding one in advanced mode.
  await expect(menu.getByRole('button')).toHaveText([
    /3\s+XInput controller 2/,
    'Select the controller you press',
    'Add a controller in advanced mode…'
  ]);

  // Chosen from the menu, the third takes the second tab's place.
  await menu.getByRole('button', { name: /3 XInput controller 2/ }).click();
  await expect(menu).toBeHidden();
  await expect(chosen(page)).toHaveText('XInput controller 2');
  await expect(tabs(page).nth(1)).toHaveText(/^3 XInput controller/);

  // A press chooses nothing until "Select the controller you press" is on, nor when it is
  // switched on; from then on, a press on another pad chooses it.
  await press(page, 0, 0, true);
  await afterPoll(page);
  await press(page, 0, 0, false);
  await afterPoll(page);
  await page.getByRole('button', { name: '1 more controllers' }).click();
  await page.getByRole('button', { name: 'Select the controller you press' }).click();
  await expect(chosen(page)).toHaveText('XInput controller 2');
  await press(page, 0, 0, true);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await press(page, 0, 0, false);
});

test('All draws every controller at once, and a caption goes back to one', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);
  await expect(page.locator('.stage .live-pad')).toHaveCount(1);

  await page.getByRole('button', { name: 'All 2' }).click();
  await expect(page.getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stage .live-pad')).toHaveCount(2);

  await page
    .locator('.stage figcaption')
    .getByRole('button', { name: /XInput controller/ })
    .click();
  await expect(page.locator('.stage .live-pad')).toHaveCount(1);
  await expect(chosen(page)).toHaveText('XInput controller');
});

test('the layout and labels chosen for a pad draw it so, and are kept for it', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const drawing = page.locator('.stage .pad-drawing');
  await expect(drawing).toHaveAttribute('data-layout', 'pad');
  await expect(page.locator('tr[data-control="south"] .label')).toHaveText('✕');

  // An arcade stick: the d-pad moves the lever, whose ball reads the direction in numpad
  // notation.
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('arcade');
  await expect(drawing).toHaveAttribute('data-layout', 'arcade');
  await press(page, 0, 14, true);
  const lever = page.locator('.stage [data-stick="dpad"]');
  await expect(lever).toHaveClass(/moved/);
  await expect(lever).toHaveCSS('--x', '-1');
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('4');
  await press(page, 0, 14, false);
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('5');

  // Xbox's labels, in the drawing and the list alike.
  const labels = page.getByRole('group', { name: 'Labels' });
  await labels.getByRole('button', { name: 'Xbox' }).click();
  await expect(labels.getByRole('button', { name: 'Xbox' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('tr[data-control="south"] .label')).toHaveText('A');

  // A layout that prints its own letters has no label set to choose.
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('retro');
  await expect(labels).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('arcade');

  // Kept for this pad.
  await page.reload();
  await connect(page, [DUALSENSE]);
  await expect(drawing).toHaveAttribute('data-layout', 'arcade');
  await expect(page.locator('tr[data-control="south"] .label')).toHaveText('A');
});

for (const [name, width, height] of [
  ['desktop', 1366, 768],
  ['tablet', 1024, 768],
  ['phone', 390, 844]
] as const) {
  test(`the screen fills the window with no page scroll, at ${name} width`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fakeGamepads(page);
    await page.goto('/');
    await connect(page, [DUALSENSE, XBOX]);
    await expect(chosen(page)).toBeAttached();
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
    });
    expect(overflow).toEqual([0, 0]);
  });
}

test('the details panel opens over the stage from 45em to 75em', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.getByRole('complementary', { name: 'Details' });
  const button = page.getByRole('button', { name: 'Details panel' });
  await expect(panel).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Close the details' }).click();
  await expect(panel).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(panel).toBeVisible();
});

test('a phone shows the drawing or the details, by the tabs along the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);
  const sections = page.getByRole('navigation', { name: 'Sections' });
  await expect(sections.getByRole('button', { name: 'Overview' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('.stage .live-pad')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeHidden();

  await sections.getByRole('button', { name: 'Device' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible();
  // The toolbar's pickers are in the details.
  await expect(page.getByRole('combobox', { name: 'Layout' })).toBeVisible();

  // The tabs become a picker.
  await expect(tabs(page).first()).toBeHidden();
  await page.getByRole('button', { name: /1 DualSense Wireless Controller/ }).click();
  await page.getByRole('button', { name: /^2 XInput controller/ }).click();
  await expect(chosen(page)).toHaveText('XInput controller');
});

test('the website draws no window buttons', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByRole('button', { name: 'Minimise' })).toHaveCount(0);
});

test("in the app, the top bar is the window's title bar", async ({ page }) => {
  // A fake Tauri host that records what the page asks of its window, and an engine with no pads.
  await page.addInitScript(() => {
    const asked: unknown[] = [];
    let maximized = false;
    (window as unknown as { asked: unknown[] }).asked = asked;
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      unregisterCallback: () => {},
      async invoke(cmd: string, args: { action?: string }) {
        if (cmd === 'window_maximized') return maximized;
        if (cmd === 'window_control') {
          asked.push(args.action);
          if (args.action === 'toggle_maximize') {
            maximized = !maximized;
            window.dispatchEvent(new Event('resize'));
          }
          return null;
        }
        // The engine never answers, so the page waits for it.
        return new Promise(() => {});
      }
    };
  });
  await page.goto('/');
  const asked = () => page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);

  await page.getByRole('button', { name: 'Minimise' }).click();
  await page.getByRole('button', { name: 'Maximise' }).click();
  // Maximised, the window's button restores it.
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('button', { name: 'Maximise' })).toBeVisible();

  // A press on the bar's empty space drags the window, and a double click maximises it; a press
  // on anything the bar holds is left to it.
  const bar = page.getByRole('banner');
  const box = (await page.locator('header.top .spacer').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await bar.getByRole('button', { name: 'Settings' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await asked()).toEqual([
    'minimize',
    'toggle_maximize',
    'toggle_maximize',
    'start_dragging',
    'start_dragging',
    'toggle_maximize',
    'close'
  ]);
});

test('a pad drawn by a guess says so, and "Not now" hides it from then on', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  // HORI's vendor id: padbench cannot tell its pads apart yet, so the pad drawing is a guess.
  await connect(page, ['Wireless Controller (STANDARD GAMEPAD Vendor: 0f0d Product: 00c1)']);
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);

  // Change layout goes to the layout picker.
  await notice.getByRole('button', { name: 'Change layout' }).click();
  await expect(page.getByRole('combobox', { name: 'Layout' })).toBeFocused();

  await notice.getByRole('button', { name: 'Not now' }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await connect(page, ['Wireless Controller (STANDARD GAMEPAD Vendor: 0f0d Product: 00c1)']);
  await expect(chosen(page)).toBeVisible();
  await expect(page.locator('[data-notice]')).toHaveCount(0);
});

test('a pad of a known family, or one the player chose a drawing for, has no such notice', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [
    DUALSENSE,
    'Wireless Controller (STANDARD GAMEPAD Vendor: 0f0d Product: 00c1)'
  ]);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);
  await tabs(page).nth(1).click();
  await expect(page.locator('[data-notice="layout"]')).toBeVisible();
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('fight-pad');
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);
});
