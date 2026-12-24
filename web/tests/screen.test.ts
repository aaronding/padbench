import { expect, test, type Locator, type Page } from '@playwright/test';
import { phoneBrowser } from './phone';

// The screen's frame (docs/plan.md, The screen): the controller tabs, "+N" and All, choosing
// the controller with input, the stage's heading with the pad's name and its tools, the layout
// and label set, the three widths with no page scroll, and in the app the window's own title bar,
// its menu on a right click, and no browser menu elsewhere.

interface FakePads {
  /** Plugs in a pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Presses or releases a button of the pad in `slot`. */
  press(slot: number, index: number, down: boolean): void;
  /** Moves an axis of the pad in `slot`. */
  tilt(slot: number, axis: number, value: number): void;
}

type Fakes = { fakePads: FakePads };

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
/** A PlayStation pad that is not drawn as itself, so its layout is chosen as any pad's is. */
const EDGE = 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)';
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
/** A pad with ids no list or record knows. */
const UNKNOWN = 'USB Gamepad (STANDARD GAMEPAD Vendor: abcd Product: 1234)';

/** Fakes the Gamepad API in the page, with four slots of standard pads with 17 buttons. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      // A new array each call, as every browser gives.
      value: () => [...slots]
    });
    type Pad = { buttons: unknown[]; axes: number[]; timestamp: number };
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
        // The actuator a test gave the page, where it gave one, as a browser gives a pad it can
        // rumble one from the start.
        const actuator = (window as unknown as { actuator?: unknown }).actuator;
        if (actuator) Object.assign(pad, { vibrationActuator: actuator });
        slots[slot] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(slot, index, down) {
        const pad = slots[slot] as Pad;
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      },
      tilt(slot, axis, value) {
        const pad = slots[slot] as Pad;
        pad.axes[axis] = value;
        pad.timestamp = performance.now();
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
  // A pad is drawn once the tester's later parts are in, which the page loads once it has painted
  // (docs/plan.md, Performance); until then the stage keeps the empty pad's outline.
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
}

/** The label the Buttons card gives its first control not pressed yet: the bottom face button's,
 * before anything is pressed. */
function firstLabel(page: Page) {
  return page.locator('#stage ul.buttons li[data-seen="false"] .control-label').first();
}

function tilt(page: Page, slot: number, axis: number, value: number) {
  return page.evaluate(
    ([slot, axis, value]) => (window as unknown as Fakes).fakePads.tilt(slot, axis, value),
    [slot, axis, value]
  );
}

function press(page: Page, slot: number, index: number, down: boolean) {
  return page.evaluate(
    ([slot, index, down]) =>
      (window as unknown as Fakes).fakePads.press(slot as number, index as number, down as boolean),
    [slot, index, down]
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

/** The chosen controller's name at the stage's head, with what is known of it under it. */
function heading(page: Page) {
  return page.locator('#stage [data-pad-name]');
}

/** The pad tools' Layout, whose tooltip names how the chosen pad is drawn. */
function layout(page: Page) {
  return page.locator('#stage').getByRole('button', { name: 'Layout', exact: true });
}

/** Draws the chosen pad as a layout, from Layout's choices, and with a label set where one is
 * given, from the same menu. */
async function pickLayout(page: Page, name: string, labels?: string): Promise<void> {
  await layout(page).click();
  await page.locator('.menu:visible').getByRole('button', { name, exact: true }).click();
  if (labels) {
    await layout(page).click();
    await page.locator('.menu:visible').getByRole('button', { name: labels, exact: true }).click();
  }
}

/** Runs `check`, which compares boxes on the stage, until it passes. The stage sizes the drawing
 * by its heading's and cards' heights, which it learns a frame after they change (Stage.svelte),
 * as they do when a pad connects or its layout changes; boxes read one at a time in between can
 * take one from the drawing's old size and the next from its new. */
function settled(check: () => Promise<void>): Promise<void> {
  return expect(check).toPass({ timeout: 5_000 });
}

test('input chooses a controller unless the chosen one is in use, and All is chosen by hand', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);

  // All, four squares, is named for screen readers with the count.
  await expect(tabs(page)).toHaveText(['1 DualSense', '2 XInput', '']);
  await expect(tabs(page).nth(2)).toHaveAccessibleName('All 2');
  // A tab's tooltip has the name the pad reports.
  await expect(tabs(page).nth(0)).toHaveAttribute('title', 'DualSense Wireless Controller');
  await expect(tabs(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');

  // Pressing the other pad lights its lamp while it is held, and chooses it, since the chosen one
  // has had no input.
  const lamp = tabs(page).nth(1).locator('.lamp');
  await expect(lamp).not.toHaveClass(/\bon\b/);
  await press(page, 1, 0, true);
  await expect(lamp).toHaveClass(/\bon\b/);
  await expect(chosen(page)).toHaveText('XInput');
  await press(page, 1, 0, false);
  await expect(lamp).not.toHaveClass(/\bon\b/);

  // The first pressed soon after: the chosen one is in use, so it stays, and nothing goes to All.
  await press(page, 0, 0, true);
  await expect(tabs(page).nth(0).locator('.lamp')).toHaveClass(/\bon\b/);
  await press(page, 0, 0, false);
  const all = page.getByRole('button', { name: 'All 2' });
  await expect(chosen(page)).toHaveText('XInput');
  await expect(all).toHaveAttribute('aria-pressed', 'false');

  // Two seconds after the chosen one's last input, a stick pushed past a quarter of its travel
  // chooses its pad; a drifting one never does.
  await page.waitForTimeout(2_100);
  await tilt(page, 0, 0, 0.1);
  await page.waitForTimeout(100);
  await expect(chosen(page)).toHaveText('XInput');
  await tilt(page, 0, 0, 0.6);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await tilt(page, 0, 0, 0);

  // All only by hand, and it stays whatever the input.
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stage .live-pad')).toHaveCount(2);
  await page.waitForTimeout(2_100);
  await press(page, 1, 0, true);
  await press(page, 1, 0, false);
  await page.waitForTimeout(100);
  await expect(all).toHaveAttribute('aria-pressed', 'true');

  // A tab chooses one again.
  await tabs(page).nth(0).click();
  await expect(tabs(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
});

test('tabs show only with several controllers, each by its place and brand, or its place alone', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  // A lone pad has no tab, since the stage's heading names it, and there is no All.
  await connect(page, [DUALSENSE]);
  await expect(heading(page).locator('.name')).toHaveText('Sony DualSense');
  await expect(tabs(page)).toHaveCount(0);

  // Two: each shows its place and its brand, the model's or the maker's, and a pad with no brand
  // its short name; All joins them. Screen readers hear the whole name.
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(1, id), UNKNOWN);
  await expect(tabs(page)).toHaveText(['1 DualSense', '2 USB Gamepad', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');

  // With no room for the brands, only places, each with its whole name for screen readers; a
  // window this narrow has room for two tabs, "+1" holding the third.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(2, id), XBOX);
  await expect(tabs(page)).toHaveText(['1', '2', '+1', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');
  await expect(tabs(page).nth(1)).toHaveAccessibleName('2 USB Gamepad');
});

test("the top bar's divider stands only before the controllers' own, and tabs take the name's room on a phone", async ({
  page
}) => {
  // A phone's browser has no WebHID, so no "+".
  await phoneBrowser(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeGamepads(page);
  await page.goto('/');
  const bar = page.locator('header.top');
  const name = bar.locator('.brand .name');
  const divider = bar.locator('.divider');

  // Disconnected on a phone, page navigation lives in the hamburger menu, so no switcher or divider
  // sits beside the brand.
  await expect(bar.locator('[data-mobile-nav]')).toBeHidden();
  await expect(divider).toHaveCount(0);

  // A lone pad has no tab, so nothing follows the logo and the name to set apart.
  await connect(page, [DUALSENSE]);
  await expect(name).toBeVisible();
  await expect(divider).toHaveCount(0);

  // With tabs, the logo stands alone, the name still read by screen readers, and the divider sets
  // it apart from them.
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(1, id), XBOX);
  await expect(tabs(page)).toHaveCount(3);
  await expect(name).toBeHidden();
  await expect(bar.locator('.brand')).toHaveText('PadBench');
  await expect(divider).toBeVisible();

  // On a computer the name stays beside the tabs.
  const computer = await page.context().newPage();
  await computer.setViewportSize({ width: 1280, height: 800 });
  await fakeGamepads(computer);
  await computer.goto('/');
  await connect(computer, [DUALSENSE, XBOX]);
  await expect(tabs(computer)).toHaveCount(3);
  await expect(computer.locator('header.top .brand .name')).toBeVisible();
});

test('"+N" holds the controllers that do not fit, and input chooses one', async ({ page }) => {
  // Below 75em two tabs fit.
  await page.setViewportSize({ width: 1024, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX, XBOX]);

  const more = page.getByRole('button', { name: '1 more controllers' });
  await expect(more).toHaveText('+1');
  await more.click();
  const menu = page.locator('.menu:visible');
  // Adding a controller is "+"'s, after the tabs, so here there is no more.
  await expect(menu.getByRole('button')).toHaveText([/3\s+XInput 2/]);

  // Chosen from the menu, the third takes the second tab's place.
  await menu.getByRole('button', { name: /3 XInput 2/ }).click();
  await expect(menu).toBeHidden();
  await expect(chosen(page)).toHaveText('XInput 2');
  await expect(tabs(page).nth(1)).toHaveText(/^3 XInput/);

  // A press on another pad chooses it, since the one chosen from the menu has had no input.
  await press(page, 0, 0, true);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await press(page, 0, 0, false);
});

test('All draws every controller at once, with no details, and a caption goes back to one', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);
  await expect(page.locator('.stage .live-pad')).toHaveCount(1);
  const panel = page.getByRole('complementary', { name: 'Raw' });
  const button = page.getByRole('button', { name: 'Raw', exact: true });
  // Hidden by default; opened by its button before All, the panel comes back with a pad chosen from
  // its caption.
  await expect(panel).toBeHidden();
  await button.click();
  await expect(panel).toBeVisible();

  await page.getByRole('button', { name: 'All 2' }).click();
  await expect(page.getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stage .live-pad')).toHaveCount(2);
  // Each drawing has its own heading, and the stage none; the details and their button go.
  await expect(heading(page)).toHaveCount(0);
  await expect(panel).toBeHidden();
  await expect(button).toHaveCount(0);

  await page
    .locator('.stage figcaption')
    .getByRole('button', { name: /XInput/ })
    .click();
  await expect(page.locator('.stage .live-pad')).toHaveCount(1);
  await expect(chosen(page)).toHaveText('XInput');
  await expect(panel).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
});

test('the layout and labels chosen for a pad draw it so, and are kept for it', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [EDGE]);
  const drawing = page.locator('.stage .pad-drawing');
  await expect(drawing).toHaveAttribute('data-layout', 'pad');
  await expect(firstLabel(page)).toHaveText('✕');

  // Layout names the choice in its tooltip, and opens the layouts, with the label sets under
  // them. An arcade stick: the d-pad moves the lever, whose ball reads the direction in numpad
  // notation.
  await expect(layout(page)).toHaveAttribute('title', 'Pad · PlayStation');
  await pickLayout(page, 'Arcade stick');
  await expect(layout(page)).toHaveAttribute('title', 'Arcade stick · PlayStation');
  await expect(drawing).toHaveAttribute('data-layout', 'arcade');
  await press(page, 0, 14, true);
  const lever = page.locator('.stage [data-stick="dpad"]');
  await expect(lever).toHaveClass(/moved/);
  await expect(lever.locator('.knob')).toHaveCSS('--x', '-1');
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('4');
  await press(page, 0, 14, false);
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('5');

  // Xbox's labels, in the drawing and the list alike.
  await pickLayout(page, 'Arcade stick', 'Xbox');
  await expect(layout(page)).toHaveAttribute('title', 'Arcade stick · Xbox');
  await expect(firstLabel(page)).toHaveText('A');

  // Every layout keeps the label set chosen, the fight pad as the arcade stick.
  await pickLayout(page, 'Fight pad');
  await expect(layout(page)).toHaveAttribute('title', 'Fight pad · Xbox');
  await expect(drawing).toHaveAttribute('data-layout', 'fight-pad');
  await pickLayout(page, 'Arcade stick');
  await expect(layout(page)).toHaveAttribute('title', 'Arcade stick · Xbox');

  // Kept for this pad.
  await page.reload();
  await connect(page, [EDGE]);
  await expect(drawing).toHaveAttribute('data-layout', 'arcade');
  await expect(firstLabel(page)).toHaveText('A');
});

for (const [name, width, height] of [
  ['desktop', 1366, 768],
  ['tablet', 1024, 768]
] as const) {
  test(`the screen fills the window with no page scroll, at ${name} width`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fakeGamepads(page);
    await page.goto('/');
    await connect(page, [DUALSENSE, XBOX]);
    await page.locator('[data-focus-toggle]').click();
    await expect(chosen(page)).toBeAttached();
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
    });
    expect(overflow).toEqual([0, 0]);
  });
}

test('the stick circles are in the Sticks card, never one at each side of the drawing', async ({
  page
}) => {
  await fakeGamepads(page);
  // In the page-view layout, Sticks holds both stick circles side-by-side over its figures (beside
  // the drawing on wide viewports, or stacked below it on narrow ones), while Buttons sits below
  // the drawing.
  for (const [viewport, sideBySide] of [
    [{ width: 1366, height: 768 }, true],
    [{ width: 900, height: 1000 }, true],
    [{ width: 620, height: 1000 }, false]
  ] as const) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await connect(page, [XBOX]);
    const card = page.locator('#stage [data-tile="sticks"]');
    const circles = card.locator('.stick-circle');
    await expect(circles).toHaveCount(2);
    const [drawing, figures, sticks, buttons] = await Promise.all([
      page.locator('.stage .live-pad').boundingBox(),
      card.locator('.figures').boundingBox(),
      card.boundingBox(),
      page.locator('#stage [data-tile="buttons"]').boundingBox()
    ]);
    const [left, right] = await Promise.all((await circles.all()).map((c) => c.boundingBox()));
    // Both circles stay inside the Sticks card above its figures, never flanking the drawing.
    for (const circle of [left!, right!]) {
      expect(circle.x).toBeGreaterThanOrEqual(sticks!.x - 1);
      expect(circle.x + circle.width).toBeLessThanOrEqual(sticks!.x + sticks!.width + 1);
      expect(circle.y + circle.height).toBeLessThanOrEqual(figures!.y + 1);
    }
    expect(left!.x).toBeLessThan(right!.x);
    expect(buttons!.y).toBeGreaterThanOrEqual(drawing!.y + drawing!.height - 1);
    if (sideBySide) {
      expect(drawing!.x + drawing!.width).toBeLessThanOrEqual(sticks!.x + 1);
    } else {
      expect(sticks!.y).toBeGreaterThanOrEqual(drawing!.y + drawing!.height - 1);
    }
  }
});

test.describe('at 150% scaling', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5 });

  test('a stick circle is drawn round and whole when it needs a new canvas’s own width', async ({
    page
  }) => {
    // A circle 200 pixels across needs 300 device pixels here, the width a new canvas starts at,
    // beside a height of 150.
    await fakeGamepads(page);
    await page.goto('/');
    await connect(page, [DUALSENSE]);
    // Through the CSSOM, which the page's security policy allows, unlike a tag.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('#stage [data-tile="sticks"] .circle { inline-size: 200px !important; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
    const canvas = page.locator('canvas[data-stick-circle="left"]');
    await expect
      .poll(() => canvas.evaluate((c: HTMLCanvasElement) => [c.clientWidth, c.width, c.height]))
      .toEqual([200, 300, 300]);
    // The gate, drawn on a canvas of its own and copied in, reaches the lower half too: its
    // cross and its ring of full travel, under the centre.
    const below = await canvas.evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext('2d')!.getImageData(140, 200, 20, 90).data;
      return pixels.filter((_, i) => i % 4 === 3 && pixels[i] > 0).length;
    });
    expect(below).toBeGreaterThan(0);
  });
});

test('a pad lying still draws nothing, and its stick circles draw as the stick moves', async ({
  page
}) => {
  // Counts what is drawn into the stick circles, each clearing its canvas as it draws.
  await page.addInitScript(() => {
    const w = window as unknown as { drawn: number };
    w.drawn = 0;
    const clearRect = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.matches('[data-stick-circle]')) w.drawn++;
      return clearRect.apply(this, args);
    };
  });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn);
  /** What a second brings: the circles' draws, and the changes anywhere on the stage. */
  const second = () =>
    page.evaluate(
      () =>
        new Promise<{ drawn: number; changed: number }>((resolve) => {
          const w = window as unknown as { drawn: number };
          const from = w.drawn;
          let changed = 0;
          const observer = new MutationObserver((records) => (changed += records.length));
          observer.observe(document.querySelector('#stage')!, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true
          });
          setTimeout(() => {
            observer.disconnect();
            resolve({ drawn: w.drawn - from, changed });
          }, 1000);
        })
    );
  // Once it settles, a second of it lying still draws nothing and writes nothing.
  await expect.poll(second, { timeout: 15_000 }).toEqual({ drawn: 0, changed: 0 });
  // Its stick pushed, the circle draws it where it went, and so on as it moves.
  const before = await drawn();
  await page.evaluate(() => (window as unknown as Fakes).fakePads.tilt(0, 0, 0.6));
  await expect.poll(drawn).toBeGreaterThan(before);
});

test('the drawing and the controls are not selected with the text around them', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [XBOX, DUALSENSE]);
  const selectable = (locator: import('@playwright/test').Locator) =>
    locator.evaluate((element) => getComputedStyle(element).userSelect !== 'none');
  expect(await selectable(page.locator('.stage .pad-drawing text').first())).toBe(false);
  expect(await selectable(page.locator('.stage .meters').first())).toBe(false);
  expect(await selectable(layout(page))).toBe(false);
  // The PlayStation stage's trigger columns are meters too.
  await tabs(page).nth(1).click();
  expect(await selectable(page.locator('.stage [data-meter]').first())).toBe(false);
  expect(await selectable(page.locator('footer.status'))).toBe(false);
  // What is read stays selectable, to be copied.
  expect(await selectable(page.locator('#stage ul.buttons'))).toBe(true);
});

test("from 45em the Raw panel docks beside the stage when opened, headed by the pad's name and tools", async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.getByRole('complementary', { name: 'Raw' });
  await expect(panel).toBeHidden();
  await page.locator('[data-focus-toggle]').click();
  await expect(panel).toBeVisible();
  // Beside the stage, level with it, not over it.
  const box = (await panel.boundingBox())!;
  const stage = (await page.locator('#stage').boundingBox())!;
  expect(box.y).toBe(stage.y);
  expect(stage.x + stage.width).toBeLessThanOrEqual(box.x + 1);
  // The pad's name heads the stage with its USB IDs under it, and its tools at the heading's end.
  await expect(heading(page).locator('.name')).toHaveText('Sony DualSense');
  await expect(heading(page).locator('[data-ids]')).toHaveText('054c:0ce6');
  const bar = page.locator('#stage .pad-tools');
  await expect(bar.getByRole('group', { name: 'Read through' })).toBeVisible();
  const name = (await heading(page).boundingBox())!;
  const tools = (await bar.boundingBox())!;
  expect(tools.x).toBeGreaterThan(name.x + name.width);
  expect(tools.width).toBeLessThan(stage.width * 0.6);
  // Clicking the pad's name opens the Raw panel when closed.
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await expect(panel).toBeHidden();
  await heading(page).getByRole('button', { name: 'Sony DualSense' }).click();
  await expect(panel).toBeVisible();
  // The Raw button hides it; it has no close button of its own.
  await expect(panel.getByRole('button', { name: /Close/ })).toHaveCount(0);
});

test("a phone's menu holds Raw and Settings, over the drawing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await phoneBrowser(page);
  await fakeGamepads(page);
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const drawer = page.locator('.phone-menu .drawer');
  const tablist = drawer.getByRole('tablist');
  const tab = (name: string) => drawer.getByRole('tab', { name, exact: true });
  const mode = drawer.locator('button.mode-toggle');
  // With no controller there are no details: the menu holds the settings alone, with no tabs, its
  // button lit while it is open.
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(mode).toBeVisible();
  await expect(tablist).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');

  await connect(page, [DUALSENSE, XBOX]);
  // No status bar, no details panel and no Raw toggle button: what they would hold is in the menu.
  await expect(page.locator('footer.status')).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Raw', exact: true })).toBeHidden();
  await expect(page.locator('.stage .live-pad')).toBeVisible();
  // The menu's button stands in the middle of the top bar's height.
  const [bar, button] = await Promise.all(
    [page.locator('header.top'), menu].map(async (locator) => (await locator.boundingBox())!)
  );
  expect(Math.abs(button.y + button.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(1);

  // With a controller, two tabs of one width, each an icon beside its name: Raw and Settings; it
  // opens at Raw, over the drawing.
  await menu.click();
  await expect(tablist.getByRole('tab')).toHaveText(['Raw', 'Settings']);
  await expect(tab('Raw')).toHaveAttribute('aria-selected', 'true');
  await expect(drawer.getByRole('tabpanel')).toContainText('054c:0ce6');
  const widths = await tablist
    .getByRole('tab')
    .evaluateAll((tabs) => tabs.map((each) => Math.round(each.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);
  // Each tab as tall as it is: Settings leaves the stage showing under it; Raw, taller than the
  // screen leaves, scrolls inside, the tabs staying at its top.
  await tab('Settings').click();
  await expect(tab('Settings')).toHaveAttribute('aria-selected', 'true');
  await expect(mode).toBeVisible();
  const settings = (await drawer.boundingBox())!;
  expect(settings.y + settings.height).toBeLessThan(600);
  await tab('Raw').click();
  await expect(tab('Raw')).toHaveAttribute('aria-selected', 'true');
  const raw = (await drawer.boundingBox())!;
  expect(raw.y + raw.height).toBeLessThanOrEqual(844);
  expect(await drawer.evaluate((panel) => panel.scrollHeight > panel.clientHeight)).toBe(true);
  await drawer.evaluate((panel) => panel.scrollTo(0, panel.scrollHeight));
  await expect(tab('Raw')).toBeInViewport();
  // Its button closes it, and it opens again at the tab last chosen; a press on the stage under
  // it closes it too, here beside the cards, clear of anything a press there would work.
  await menu.click();
  await expect(drawer).toBeHidden();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(tab('Raw')).toHaveAttribute('aria-selected', 'true');
  await tab('Settings').click();
  await page.mouse.click(4, 700);
  await expect(drawer).toBeHidden();
  // The pad's name opens it at Raw, as it opens the docked panel.
  await heading(page).locator('.name').click();
  await expect(drawer).toBeVisible();
  await expect(tab('Raw')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // Beside the logo, which stands alone, the tabs have room for their concise names, and screen
  // readers hear the whole name.
  await expect(tabs(page)).toHaveText(['1 DualSense', '2 XInput', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');
  await expect(tabs(page).nth(1)).toHaveAccessibleName(/^2 XInput/);
  await tabs(page).nth(1).click();
  await expect(heading(page).locator('.name')).toHaveText('XInput');

  // All shows no details, so the menu holds the settings alone; a drawing's heading brings the
  // tabs back.
  await page.getByRole('button', { name: 'All 2' }).click();
  await menu.click();
  await expect(tablist).toHaveCount(0);
  await expect(mode).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .locator('.stage figcaption')
    .getByRole('button', { name: /XInput/ })
    .click();
  await menu.click();
  await expect(tab('Raw')).toBeVisible();

  // Settings: the mode, the language, and navigation rows (ordinary height where the pointer is a
  // mouse), without duplicating the footer's About, Privacy and Feedback links.
  await tab('Settings').click();
  await expect(mode).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'High contrast' })).toHaveCount(0);
  await expect(drawer.getByRole('combobox', { name: 'Language' })).toBeVisible();
  for (const row of ['Tester', 'Polling rate', 'Games', 'Help']) {
    await expect(drawer.getByRole('button', { name: row, exact: true })).toBeVisible();
  }
  for (const footerOnly of ['Feedback', 'About', 'Privacy']) {
    await expect(drawer.getByRole('button', { name: footerOnly, exact: true })).toHaveCount(0);
  }
  const helpRow = (await drawer.getByRole('button', { name: 'Help', exact: true }).boundingBox())!;
  expect(helpRow.height).toBeLessThan(48);
  // A press beside it closes it.
  await page.mouse.click(200, 700);
  await expect(drawer).toBeHidden();
});

test('a phone held upright scrolls as a page, the drawing, Buttons and Sticks one under another', async ({
  page
}) => {
  await fakeGamepads(page);
  const overflow = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const stage = document.getElementById('stage')!;
      return {
        down: root.scrollHeight - root.clientHeight,
        across: root.scrollWidth - root.clientWidth,
        stage: stage.scrollHeight - stage.clientHeight
      };
    });
  // An iPhone SE with Safari's bars showing: the page scrolls, never the stage inside it, so the
  // browser can tuck its bars away.
  await phoneBrowser(page);
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const short = await overflow();
  expect(short.down).toBeGreaterThan(0);
  expect(short.across).toBe(0);
  expect(short.stage).toBe(0);

  // An iPhone 15 with them tucked away holds the drawing, Buttons and Sticks on the first screen,
  // in that order, with the 1-line footer below and the long SEO guide hidden; a standard pad's
  // buttons take two rows.
  await page.setViewportSize({ width: 393, height: 790 });
  await expect(page.locator('[data-seo-content]')).toBeHidden();
  await expect(page.locator('footer.web-foot')).toBeVisible();
  const [drawing, buttons, sticks] = await Promise.all(
    [
      page.locator('#stage .live-pad'),
      page.locator('#stage [data-tile="buttons"]'),
      page.locator('#stage [data-tile="sticks"]')
    ].map(async (locator) => (await locator.boundingBox())!)
  );
  expect(drawing.y + drawing.height).toBeLessThanOrEqual(buttons.y + 1);
  expect(buttons.y + buttons.height).toBeLessThanOrEqual(sticks.y + 1);
  expect(sticks.y + sticks.height).toBeLessThanOrEqual(790);
  expect((await overflow()).stage).toBe(0);
  const rows = await page
    .locator('#stage ul.buttons > li')
    .evaluateAll((tiles) => new Set(tiles.map((tile) => tile.getBoundingClientRect().top)).size);
  expect(rows).toBe(2);
});

/** Opens the pad tools' Layout menu and gives where its list stands, its left and right edges. */
async function layoutMenu(page: Page): Promise<[number, number]> {
  await page.locator('#stage').getByRole('button', { name: 'Layout', exact: true }).click();
  const list = page
    .locator('.menu-wrap', { has: page.locator('[data-layout-picker]') })
    .locator('.menu');
  await expect(list).toBeVisible();
  const box = (await list.boundingBox())!;
  return [box.x, box.x + box.width];
}

test("on a phone, the pad tools' menus stay on the screen, however large its text", async ({
  page
}) => {
  await phoneBrowser(page);
  await fakeGamepads(page);
  // An iPhone SE, its text set larger, which the page follows: Layout ends further from the
  // screen's end than its list is wide, so the list, opening towards the start, moves along.
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/');
  await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
  await connect(page, [UNKNOWN]);
  const [left, right] = await layoutMenu(page);
  expect(left).toBeGreaterThanOrEqual(8 - 0.5);
  expect(right).toBeLessThanOrEqual(375 - 8 + 0.5);
});

test("a narrow window on a computer keeps the pad's tools, the source's segments, and top-bar Games on the screen", async ({
  page
}) => {
  await page.setViewportSize({ width: 800, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  // Below 58em on desktop, Tester/Polling rate collapse into the switcher while Games and Help stay
  // accessible in the top bar.
  const top = page.getByRole('banner');
  await expect(top.locator('[data-mobile-nav]')).toBeVisible();
  await expect(top.getByRole('button', { name: 'Games', exact: true })).toBeVisible();
  await expect(top.getByRole('link', { name: 'Help', exact: true })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(
    page.locator('#stage .pad-tools').getByRole('button', { name: 'WebHID', exact: true })
  ).toBeVisible();
  const across = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(across).toBe(0);
});

test.describe('on a touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the menu's controls and rows are a finger's size", async ({ page, browserName }) => {
    // Firefox has no mobile emulation, so its pointer stays a mouse.
    test.skip(browserName === 'firefox', 'no mobile emulation');
    await phoneBrowser(page);
    await page.goto('/');
    await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
    await page.getByRole('button', { name: 'Menu', exact: true }).tap();
    const sheet = page.locator('.phone-menu .drawer');
    for (const control of [
      sheet.locator('button.mode-toggle'),
      sheet.getByRole('combobox', { name: 'Language' }),
      ...['Tester', 'Polling rate', 'Games', 'Help'].map((name) =>
        sheet.getByRole('button', { name, exact: true })
      )
    ]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await sheet.locator('button.mode-toggle').tap();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  });
});

test.describe('on a phone held sideways', () => {
  test.use({ viewport: { width: 734, height: 343 }, hasTouch: true, isMobile: true });

  test('the drawing stands beside Sticks and Buttons, on one screen that nothing scrolls', async ({
    page,
    browserName
  }) => {
    test.skip(browserName === 'firefox', 'no mobile emulation');
    await phoneBrowser(page);
    await fakeGamepads(page);
    await page.addInitScript(() => {
      // An actuator that plays the dual rumble, as a phone's browser may give a pad.
      (window as unknown as { actuator: unknown }).actuator = {
        effects: ['dual-rumble'],
        playEffect: () => Promise.resolve('complete'),
        reset: () => Promise.resolve('complete')
      };
    });
    await page.goto('/');
    await connect(page, [DUALSENSE]);
    // As on a phone held upright: no status bar and no docked details, the menu holding them.
    await expect(page.locator('footer.status')).toBeHidden();
    await expect(page.getByRole('complementary', { name: 'Details' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
    const drawing = page.locator('#stage .live-pad');
    const sticks = page.locator('#stage [data-tile="sticks"]');
    const buttons = page.locator('#stage [data-tile="buttons"]');
    const box = async (locator: Locator) => (await locator.boundingBox())!;
    /** The Sticks card's rows of figures, each height they come in, and the figures and names cut
     * short. */
    const figures = () =>
      sticks.locator('.figures tbody tr').evaluateAll((rows) => ({
        heights: [...new Set(rows.map((row) => Math.round(row.getBoundingClientRect().height)))],
        cut: rows
          .flatMap((row) => [...row.children])
          .filter((cell) => cell.scrollWidth > cell.clientWidth)
          .map((cell) => cell.textContent)
      }));
    // An iPhone 15 with Safari's bars showing, with its tab row too, and with them tucked away; and
    // an iPhone SE, with the bars and with the tab row.
    for (const [width, height] of [
      [734, 343],
      [734, 295],
      [734, 393],
      [667, 325],
      [667, 277]
    ]) {
      await page.setViewportSize({ width, height });
      const [pad, left, right] = await Promise.all([box(drawing), box(sticks), box(buttons)]);
      expect(pad.x + pad.width).toBeLessThanOrEqual(left.x + 1);
      expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
      for (const each of [pad, left, right])
        expect(each.y + each.height).toBeLessThanOrEqual(height);
      const overflow = await page.evaluate(() => {
        const root = document.documentElement;
        return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
      });
      expect(overflow).toEqual([0, 0]);
      // Sticks as wide as its figures need, each on one line and none cut short, the hint to
      // rotate the stick among them; Buttons three tiles a row, the last row in the card.
      expect(await figures()).toEqual({ heights: [expect.any(Number)], cut: [] });
      const tiles = await buttons.locator('.tiles > li').evaluateAll((tiles) =>
        tiles.map((tile) => {
          const { top, bottom } = tile.getBoundingClientRect();
          return { top: Math.round(top), bottom };
        })
      );
      expect(tiles.filter((tile) => tile.top === tiles[0].top)).toHaveLength(3);
      expect(tiles.at(-1)!.bottom).toBeLessThanOrEqual(right.y + right.height);
    }

    // Vibrate's card takes Sticks' and Buttons' place, and the drawing keeps its size.
    await page.setViewportSize({ width: 734, height: 343 });
    const before = await box(drawing);
    await page.locator('#stage').getByRole('button', { name: 'Vibrate', exact: true }).tap();
    const card = page.locator('[data-motor-test]');
    await expect(card).toBeVisible();
    await expect(sticks).toBeHidden();
    const [after, motors] = await Promise.all([box(drawing), box(card)]);
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(after[side]).toBeCloseTo(before[side], 0);
    }
    expect(motors.x).toBeGreaterThanOrEqual(after.x + after.width);

    // The name opens the menu at Raw, over the drawing, scrolling inside where it is taller
    // than the screen leaves, so the page stays one screen.
    await heading(page).locator('.name').tap();
    const drawer = page.locator('.phone-menu .drawer');
    await expect(drawer.getByRole('tab', { name: 'Raw', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const menu = (await drawer.boundingBox())!;
    expect(menu.y + menu.height).toBeLessThanOrEqual(343);
    expect(await drawer.evaluate((panel) => panel.scrollHeight > panel.clientHeight)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(343);
  });

  test("a pad with sticks drawn as a leverless board has Opposite directions in Sticks' place", async ({
    page,
    browserName
  }) => {
    test.skip(browserName === 'firefox', 'no mobile emulation');
    await phoneBrowser(page);
    await fakeGamepads(page);
    await page.goto('/');
    await connect(page, [EDGE]);
    const sticks = page.locator('#stage [data-tile="sticks"]');
    await expect(sticks).toBeVisible();
    // The columns beside the drawing have no room for it under Buttons, and the drawing shows no
    // sticks.
    await pickLayout(page, 'Leverless');
    const card = page.locator('#stage [data-tile="socd"]');
    await expect(card).toBeVisible();
    await expect(sticks).toHaveCount(0);
    const [socd, buttons] = await Promise.all([
      card.boundingBox(),
      page.locator('#stage [data-tile="buttons"]').boundingBox()
    ]);
    expect(socd!.x + socd!.width).toBeLessThanOrEqual(buttons!.x + 1);
    expect(socd!.y + socd!.height).toBeLessThanOrEqual(343);
    // Each pair's name over what it does, which keeps to a line.
    const [name, result] = await Promise.all([
      card.locator('dt').first().boundingBox(),
      card.locator('dd').first().boundingBox()
    ]);
    expect(result!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
    expect(result!.height).toBeLessThan(1.5 * name!.height);
  });
});

/** Whether a right click on `target` would open the browser's own menu: whether the page let the
 * click's contextmenu event through. */
async function opensBrowserMenu(page: Page, target: Locator): Promise<boolean> {
  await page.evaluate(() =>
    addEventListener(
      'contextmenu',
      (event) => ((window as unknown as { menu: boolean }).menu = !event.defaultPrevented),
      { once: true }
    )
  );
  await target.click({ button: 'right' });
  return page.evaluate(() => (window as unknown as { menu: boolean }).menu);
}

test('the website draws no window buttons, and leaves the browser its menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.getByRole('button', { name: 'Minimise' })).toHaveCount(0);
  expect(await opensBrowserMenu(page, page.locator('#stage'))).toBe(true);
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
  // The landing, as on the website, but for the heading's browser.
  const landing = page.locator('#stage [data-landing]');
  await expect(
    landing.getByRole('heading', { name: 'Test everything', exact: true })
  ).toBeVisible();
  await expect(landing).toContainText('Connect a controller, then press any button');
  await expect(landing.getByText('in your browser')).toBeHidden();
  await expect(page.getByRole('region', { name: 'What each tab shows' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Minimise' }).click();
  await page.getByRole('button', { name: 'Maximise' }).click();
  // Maximised, the window's button restores it.
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('button', { name: 'Maximise' })).toBeVisible();

  // A press on the bar's empty space drags the window, and a double click maximises it; a press
  // on anything the bar holds is left to it.
  const bar = page.getByRole('banner');
  const box = (await page.locator('header.top .tab-row').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  // A right click there opens the window's menu, as a system title bar's does, and one on a button
  // the bar holds does not.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await bar.getByRole('button', { name: 'Minimise' }).click({ button: 'right' });
  await bar.getByRole('button', { name: 'Minimise' }).click();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await asked()).toEqual([
    'minimize',
    'toggle_maximize',
    'toggle_maximize',
    'start_dragging',
    'start_dragging',
    'toggle_maximize',
    'show_menu',
    'minimize',
    'close'
  ]);

  // Anywhere in the app a right click opens no browser menu, as in a native app, but in a text
  // field, where it cuts, copies and pastes.
  expect(await opensBrowserMenu(page, page.locator('#stage'))).toBe(false);
  expect(await opensBrowserMenu(page, bar.getByRole('button', { name: 'Minimise' }))).toBe(false);
  await page.evaluate(() => {
    const field = Object.assign(document.createElement('input'), { type: 'text', id: 'typing' });
    field.style.cssText = 'position: fixed; inset: 0 auto auto 0; z-index: 10';
    document.body.append(field);
  });
  expect(await opensBrowserMenu(page, page.locator('#typing'))).toBe(true);
});

test("in the app, the window's buttons stay on the screen, however narrow or short the window", async ({
  page
}) => {
  // A fake Tauri host, its engine with no pads.
  await page.addInitScript(() => {
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      unregisterCallback: () => {},
      async invoke(cmd: string) {
        if (cmd === 'window_maximized') return false;
        return cmd.startsWith('engine_') ? new Promise(() => {}) : null;
      }
    };
  });
  // The app's least width, as its host sets it: the computer's layout, with no menu and no page
  // scroll, the window's buttons within the window.
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto('/');
  const close = page.getByRole('button', { name: 'Close', exact: true });
  const shown = async () => {
    const box = (await close.boundingBox())!;
    return box.x >= 0 && box.x + box.width <= 400 && box.y >= 0 && box.y < 48;
  };
  await expect(close).toBeVisible();
  expect(await shown()).toBe(true);
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  // Its least height, too short for the screen, which scrolls as a page: the title bar stays at
  // the window's top.
  await page.setViewportSize({ width: 400, height: 320 });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  expect(await shown()).toBe(true);
});

test('a pad drawn by a guess says so, and "Not now" hides it from then on', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  // Ids no list or record knows, and a common name: the pad drawing is a guess.
  await connect(page, [UNKNOWN]);
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);
  // Its shadow is a box's, not a filter, which the browser would draw again with whatever is
  // drawn near it, as the stick circles under it are while their sticks move.
  await expect(notice).toHaveCSS('filter', 'none');
  await expect(notice).not.toHaveCSS('box-shadow', 'none');

  // Change layout opens the layout picker, on the layout it draws now.
  await notice.getByRole('button', { name: 'Change layout' }).click();
  await expect(
    page.locator('.menu:visible').getByRole('button', { name: 'Pad', exact: true })
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(layout(page)).toBeFocused();

  await notice.getByRole('button', { name: 'Not now' }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await connect(page, [UNKNOWN]);
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await expect(page.locator('[data-notice]')).toHaveCount(0);
});

test('a pad padbench can place, or one the player chose a drawing for, has no such notice', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, UNKNOWN]);
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);
  await tabs(page).nth(1).click();
  await expect(page.locator('[data-notice="layout"]')).toBeVisible();
  await pickLayout(page, 'Fight pad', 'PlayStation');
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);
});

test('a pad whose ids padbench knows is drawn as they say, with their labels', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  // HORI's Fighting Commander for PS4: SDL's list gives the family, the override file the layout.
  await connect(page, ['Wireless Controller (STANDARD GAMEPAD Vendor: 0f0d Product: 0084)']);
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'fight-pad');
  await expect(layout(page)).toHaveAttribute('title', 'Fight pad · PlayStation');
  await expect(firstLabel(page)).toHaveText('✕');
  // A PS4 pad prints Share where the DualSense prints Create.
  await expect(page.locator('#stage ul.buttons')).toContainText('Share');
  await expect(page.locator('#stage ul.buttons')).not.toContainText('Create');
  await expect(page.locator('[data-notice="layout"]')).toHaveCount(0);

  // HORI's pad for the Switch: its family is a Switch pad's, so it is drawn as a pad with
  // Nintendo's labels.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakePads.connect(
      1,
      'HORIPAD for Nintendo Switch (STANDARD GAMEPAD Vendor: 0f0d Product: 00c1)'
    )
  );
  await tabs(page).nth(1).click();
  await expect(layout(page)).toHaveAttribute('title', 'Pad · Nintendo');
  await expect(firstLabel(page)).toHaveText('B');
});

test('a pad is drawn as a guess, and says so, when the models cannot be read', async ({ page }) => {
  await page.route('**/models.json', (route) => route.fulfill({ status: 404 }));
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, ['Wireless Controller (STANDARD GAMEPAD Vendor: 0f0d Product: 0084)']);
  await expect(page.locator('[data-notice="layout"]')).toHaveText(
    /Drawn as a pad with Xbox labels\. Not right\?/
  );
});

test('Vibrate plays each motor where the browser rumbles the pad, and DualSense cards offer WebHID', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);
  // Without a browser actuator on DualSense, the Light, Triggers and Vibrate cards sit on the stage
  // offering Use WebHID where the browser has it, and Raw's source row offers Use WebHID too.
  const hid = await page.evaluate(() => 'hid' in navigator);
  await expect(page.locator('#stage [data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-trigger-card]')).toBeVisible();
  await expect(page.locator('#stage [data-motor-test]')).toBeVisible();
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  const useWebHid = page
    .locator('article.controller [data-source]')
    .getByRole('button', { name: 'Use WebHID' });
  if (hid) await expect(useWebHid).toHaveText('Use WebHID');
  else await expect(useWebHid).toHaveCount(0);

  // On Xbox 360 without an actuator, there is no Light or Vibrate card until an actuator appears.
  await tabs(page).nth(1).click();
  await expect(page.locator('#stage [data-light-panel]')).toHaveCount(0);
  await expect(page.locator('#stage [data-motor-test]')).toHaveCount(0);

  // The Xbox pad gets an actuator that lists dual-rumble among its effects, as Chrome gives one.
  const actuator = (effects: string[], result: string) =>
    page.evaluate(
      ([effects, result]) => {
        const rumbled: unknown[] = [];
        (window as unknown as { rumbled: unknown[] }).rumbled = rumbled;
        const pad = navigator.getGamepads()[1] as unknown as Record<string, unknown>;
        pad.vibrationActuator = {
          type: 'dual-rumble',
          effects,
          playEffect(type: string, params: unknown) {
            rumbled.push([type, params]);
            return Promise.resolve(result);
          },
          reset() {
            rumbled.push(['reset']);
            return Promise.resolve('complete');
          }
        };
      },
      [effects, result] as const
    );
  await actuator(['dual-rumble'], 'complete');
  await tabs(page).nth(0).click();
  await tabs(page).nth(1).click();
  const card = page.locator('#stage [data-motor-test]');
  const left = card.locator('[data-motor-row="left"] [data-play]');
  const right = card.locator('[data-motor-row="right"] [data-play]');
  await left.click();
  const rumble = { duration: 1000, startDelay: 0 };
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { rumbled: unknown[] }).rumbled[0]))
    .toEqual(['dual-rumble', { ...rumble, strongMagnitude: 0.5, weakMagnitude: 0 }]);
  await right.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { rumbled: unknown[] }).rumbled.at(-1)))
    .toEqual(['dual-rumble', { ...rumble, strongMagnitude: 0, weakMagnitude: 0.5 }]);
  await right.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { rumbled: unknown[] }).rumbled.at(-1)))
    .toEqual(['reset']);

  // An actuator that lists no rumble removes the motor test.
  await actuator([], 'complete');
  await tabs(page).nth(0).click();
  await tabs(page).nth(1).click();
  await expect(card).toHaveCount(0);
});

test('on the PlayStation stage, the motor test plays through the browser where it rumbles the pad', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await page.addInitScript(() => {
    // Every pad gets an actuator that plays the dual rumble, as Chrome on a Mac gives a
    // DualSense, and records each effect and each reset.
    const played: unknown[] = [];
    (window as unknown as { played: unknown[] }).played = played;
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble'],
      playEffect: (type: string, params: unknown) => {
        played.push([type, params]);
        return new Promise((resolve) => setTimeout(() => resolve('preempted'), 50));
      },
      reset: () => {
        played.push(['reset']);
        return Promise.resolve('complete');
      }
    };
  });
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // Read now through the Gamepad API, which can rumble it: the motor test card sits on the stage,
  // with no switch to WebHID.
  const left = page.locator('[data-motor-test] [data-motor-row="left"]');
  await expect(left).toBeVisible();
  await left.locator('[data-play]').click();
  await expect
    .poll(async () => (await played())[0])
    .toEqual([
      'dual-rumble',
      { duration: 1000, startDelay: 0, strongMagnitude: 0.5, weakMagnitude: 0 }
    ]);
  // Played again, it stops, by the actuator's reset, and the pad still takes the test.
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await played()).at(-1)).toEqual(['reset']);
  await expect(left.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
});

test('Play plays a motor for four seconds, counted again from each move of its strength', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await page.addInitScript(() => {
    // An actuator that plays the dual rumble as Chrome does: an effect completes once its time is
    // up, unless a newer one or a reset cuts it short. It records each effect and each reset.
    const played: unknown[] = [];
    (window as unknown as { played: unknown[] }).played = played;
    let playing: ((result: string) => void) | undefined;
    const cut = () => {
      playing?.('preempted');
      playing = undefined;
    };
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble'],
      playEffect: (type: string, params: { duration: number }) => {
        played.push([type, params]);
        cut();
        return new Promise((resolve) => {
          playing = resolve;
          setTimeout(() => {
            if (playing !== resolve) return;
            playing = undefined;
            resolve('complete');
          }, params.duration);
        });
      },
      reset: () => {
        played.push(['reset']);
        cut();
        return Promise.resolve('complete');
      }
    };
  });
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const card = page.locator('[data-motor-test]');
  const play = card.locator('[data-motor-row="left"] [data-play]');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  // While it plays, it reads Stop with the seconds left.
  await expect(play).toHaveText('Stop 4s');
  // Its strength moved partway through, the four seconds count from then, so it plays on past
  // the first four.
  await page.waitForTimeout(2500);
  await expect(play).toHaveText(/^Stop [12]s$/);
  await card.locator('[data-strength]').press('ArrowRight');
  await expect(play).toHaveText('Stop 4s');
  await page.waitForTimeout(2500);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  // Then it stops by itself, by the actuator's reset, and the pad still takes the test.
  await expect(play).toHaveAttribute('aria-pressed', 'false', { timeout: 4000 });
  await expect(play).toHaveText('Vibrate');
  const played = await page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  expect(played.at(-1)).toEqual(['reset']);
  await expect(play).toBeEnabled();
  await expect(card.locator('.said')).toBeEmpty();
});

test("Xbox's stage plays each grip's motor and each trigger's through the browser's trigger-rumble", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await page.addInitScript(() => {
    // Every pad gets an actuator that plays the dual rumble and the trigger motors, as Chrome
    // gives an Xbox pad, and records each effect and each reset.
    const played: unknown[] = [];
    (window as unknown as { played: unknown[] }).played = played;
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble', 'trigger-rumble'],
      playEffect: (type: string, params: unknown) => {
        played.push([type, params]);
        return new Promise((resolve) => setTimeout(() => resolve('preempted'), 50));
      },
      reset: () => {
        played.push(['reset']);
        return Promise.resolve('complete');
      }
    };
  });
  await page.goto('/');
  // Chrome on Windows reads a wired one as an XInput pad with no ids, which only its actuator
  // tells from an Xbox 360 pad.
  await connect(page, [XBOX]);
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // No light card, since Windows runs the guide light.
  await expect(page.locator('#stage [data-light-panel]')).toHaveCount(0);
  // One card on the stage, a row for each grip's motor and each trigger's, the triggers named by
  // the pad's labels.
  const card = page.locator('[data-motor-test]');
  const grip = card.getByRole('group', { name: 'Left grip', exact: true });
  const trigger = card.getByRole('group', { name: 'LT', exact: true });
  await expect(card.getByRole('group', { name: 'Right grip', exact: true })).toBeVisible();
  await expect(card.getByRole('group', { name: 'RT', exact: true })).toBeVisible();
  await trigger.locator('[data-play]').click();
  const rumble = { duration: 1000, startDelay: 0 };
  await expect
    .poll(async () => (await played())[0])
    .toEqual([
      'trigger-rumble',
      { ...rumble, strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 0.5, rightTrigger: 0 }
    ]);
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-motors', 'left-trigger');
  // The grip's plays by the dual rumble, cutting the trigger's short: one at a time.
  await grip.locator('[data-play]').click();
  await expect
    .poll(async () => (await played()).at(-1))
    .toEqual(['dual-rumble', { ...rumble, strongMagnitude: 0.5, weakMagnitude: 0 }]);
  await expect(trigger.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-motors', 'left');
  // Played again, it stops, by the actuator's reset.
  await grip.locator('[data-play]').click();
  await expect.poll(async () => (await played()).at(-1)).toEqual(['reset']);

  // In a window as narrow as a phone's, the same card remains visible and plays the trigger motor.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card).toBeVisible();
  await card.getByRole('group', { name: 'RT', exact: true }).locator('[data-play]').click();
  await expect
    .poll(async () => (await played()).at(-1))
    .toEqual([
      'trigger-rumble',
      { ...rumble, strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 0, rightTrigger: 0.5 }
    ]);
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-motors', 'right-trigger');
});

test("Xbox's trigger motors say why they cannot run: Bluetooth on Windows, or a browser without them", async ({
  browser
}) => {
  // Chrome on Windows, which still offers the trigger motors over Bluetooth, where Windows leaves
  // them still.
  const windows = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 }
  });
  const page = await windows.newPage();
  await fakeGamepads(page);
  await page.addInitScript(() => {
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble', 'trigger-rumble'],
      playEffect: () => Promise.resolve('complete')
    };
  });
  await page.goto('/');
  await connect(page, ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)']);
  // Said once, in the triggers' rows' place, the grips' playing as on a cable.
  const card = page.locator('[data-motor-test]');
  await expect(card.locator('[data-no-triggers="bluetooth"]')).toHaveText(
    'Over Bluetooth, Windows leaves the trigger motors still: connect the pad by its cable to feel them.'
  );
  await expect(card.locator('[data-motor-row="right"] [data-play]')).toBeVisible();
  await expect(card.locator('[data-motor-row$="-trigger"]')).toHaveCount(0);

  // A browser whose actuator plays only the dual rumble cannot play them, wherever it runs.
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const plain = await other.newPage();
  await fakeGamepads(plain);
  await plain.addInitScript(() => {
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble'],
      playEffect: () => Promise.resolve('complete')
    };
  });
  await plain.goto('/');
  await connect(plain, ['Xbox One Controller (STANDARD GAMEPAD Vendor: 045e Product: 02ea)']);
  await expect(plain.locator('[data-motor-test] [data-no-triggers="browser"]')).toHaveText(
    'This browser cannot play the trigger motors. Chrome and Edge play them, on Windows and on a Mac.'
  );
  await windows.close();
  await other.close();
});

test("the Raw panel's button hides and shows it at every width", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.locator('aside.panel');
  await expect(panel).toBeHidden();
  await page.locator('[data-focus-toggle]').click();
  const toggle = page.locator('header.top').getByRole('button', { name: 'Raw', exact: true });
  // Entering Focus mode on a docked screen opens Raw automatically.
  await expect(panel).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const docked = (await page.locator('#stage').boundingBox())!.width;
  await toggle.click();
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const wide = (await page.locator('#stage').boundingBox())!.width;
  expect(docked).toBeLessThan(wide - 200);
  await toggle.click();
  await expect(panel).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // The docked Raw panel takes its column beside the stage.
  expect((await page.locator('#stage').boundingBox())!.width).toBeLessThan(wide - 200);

  // Narrower than 45em, the stage keeps the window's width and the Raw panel opens over its end.
  await page.setViewportSize({ width: 600, height: 800 });
  const stage = page.locator('#stage');
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect((await stage.boundingBox())!.width).toBe(600);
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
  await toggle.click();
  await expect(panel).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const over = (await panel.boundingBox())!;
  expect(Math.round(over.x + over.width)).toBe(600);
  expect((await stage.boundingBox())!.width).toBe(600);
  await toggle.click();
  await expect(panel).toBeHidden();
  await heading(page).getByRole('button', { name: 'Sony DualSense' }).click();
  await expect(panel).toBeVisible();
  // Wider again, it stays docked as left open.
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(panel).toBeVisible();
  expect((await stage.boundingBox())!.width).toBeLessThan(1366 - 200);
});

test('the pad tools show the source switcher and Layout where appropriate, while write tests live as cards and Games sits in the top bar', async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, UNKNOWN]);
  // A DualSense has no Layout (drawn as itself); its write controls (Light, Triggers, Vibrate) live
  // directly as cards on the stage, and Games lives in the top bar.
  const tools = page.locator('#stage .pad-tools');
  await expect(tools.getByRole('button', { name: 'Layout', exact: true })).toHaveCount(0);
  await expect(tools.getByRole('group', { name: 'Read through' })).toBeVisible();
  await expect(page.locator('#stage [data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-trigger-card]')).toBeVisible();
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Games', exact: true })
  ).toBeVisible();
  // A generic pad offers Layout in its pad tools.
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('USB Gamepad');
  await expect(tools.getByRole('button', { name: 'Layout', exact: true })).toBeVisible();
});

test("a pad drawn as a leverless board has the Opposite directions card in Sticks' place, whose Check opens the SOCD check", async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [EDGE]);
  const card = page.locator('#stage [data-tile="socd"]');
  const sticks = page.locator('#stage [data-tile="sticks"]');
  // Drawn as a pad, it has none, and its sticks have their card beside the drawing: Games has the
  // check, under its heading, after the games.
  await expect(page.locator('#stage [data-tile="buttons"]')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(sticks).toBeVisible();
  const sticksBox = (await sticks.boundingBox())!;
  const inPlace = async (part: Locator) => {
    const at = (await part.boundingBox())!;
    return Math.abs(at.x - sticksBox.x) < 2 && Math.abs(at.y - sticksBox.y) < 2;
  };
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await expect(
    page
      .getByRole('group', { name: 'Check', exact: true })
      .getByRole('button', { name: 'Opposite directions (SOCD)' })
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // Drawn as an arcade stick, it has no Sticks card, since the drawing shows no sticks.
  await pickLayout(page, 'Arcade stick');
  await expect(sticks).toHaveCount(0);
  await expect(card).toHaveCount(0);

  // Drawn as a leverless board, the card stands in the Sticks card's place and says what is known,
  // and its Check opens the check, which starts at once.
  await pickLayout(page, 'Leverless');
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Not checked');
  await expect(card.locator('[data-socd="vertical"]')).toHaveText('Not checked');
  await expect(sticks).toHaveCount(0);
  await expect.poll(() => inPlace(card)).toBe(true);
  await card.getByRole('button', { name: 'Check', exact: true }).click();
  const dialog = page.locator('[data-dialog="socd"]');
  await expect(dialog.locator('[data-socd-step]')).toContainText('Hold left, add right');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  // Stopped unfinished, nothing is known yet.
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Not checked');
});

test("a down direction's press times stand below it, the way it points, on an arcade stick and a leverless board", async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [EDGE]);
  const down = page.locator('#stage .frame [data-control="dpad_down"]');
  const times = page.locator('#stage [data-press-times="dpad_down"]');
  // Not above it, where they would stand on the lever's gate, or between the board's keys and its
  // function buttons.
  for (const name of ['Arcade stick', 'Leverless']) {
    await pickLayout(page, name);
    await press(page, 0, 13, true);
    await expect(down).toHaveClass(/\bpressed\b/);
    await press(page, 0, 13, false);
    await expect(times).toHaveClass(/\bbelow\b/);
    // Under the part as the page boxes it, without its outline.
    const bottom = await down.evaluate((el) => el.getBoundingClientRect().bottom);
    expect((await times.boundingBox())!.y).toBeGreaterThan(bottom);
  }
});

test('the label sets live inside Layout, not on the drawing', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [UNKNOWN, DUALSENSE]);
  const frame = page.locator('#stage .frame');
  // No floating Labels group on the drawing: Labels live inside Layout's menu.
  await expect(frame.getByRole('group', { name: 'Labels', exact: true })).toHaveCount(0);
  await layout(page).click();
  const menu = page.locator('.menu:visible');
  await expect(menu.getByRole('button', { name: 'Xbox', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  // A set chosen draws the pad with its labels, which Layout names.
  await menu.getByRole('button', { name: 'PlayStation', exact: true }).click();
  await expect(firstLabel(page)).toHaveText('✕');
  await expect(layout(page)).toHaveAttribute('title', 'Pad · PlayStation');

  // A pad drawn as itself prints its own labels, and has no Layout button.
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await expect(layout(page)).toHaveCount(0);
});

test("Layout lists Leverless once, and a leverless board's drawing draws its directions as round buttons or keyboard keys", async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [EDGE]);
  const frame = page.locator('#stage .frame');
  const toggle = frame.getByRole('group', { name: 'Directions drawn as' });
  const round = toggle.getByRole('button', { name: 'Round buttons' });
  const keys = toggle.getByRole('button', { name: 'Keyboard keys' });
  const up = frame.locator('[data-control="dpad_up"]');
  // A pad has no toggle, and Layout lists the two leverless drawings as one.
  await expect(toggle).toHaveCount(0);
  await layout(page).click();
  const menu = page.locator('.menu:visible');
  await expect(menu.getByRole('button', { name: /^Leverless/ })).toHaveText(['Leverless']);
  await menu.getByRole('button', { name: 'Leverless', exact: true }).click();

  // Drawn as a leverless board, its directions are round buttons, and the toggle in its top right
  // corner, level with its small buttons, says so.
  await expect(up).toHaveClass(/\bround\b/);
  await expect(round).toHaveAttribute('aria-pressed', 'true');
  await expect(keys).toHaveAttribute('aria-pressed', 'false');
  await settled(async () => {
    const drawing = (await frame.boundingBox())!;
    const at = (await toggle.boundingBox())!;
    const level = (await frame.locator('[data-control="guide"]').boundingBox())!;
    expect(drawing.x + drawing.width - (at.x + at.width)).toBeLessThan(drawing.width / 10);
    expect(Math.abs(at.y + at.height / 2 - (level.y + level.height / 2))).toBeLessThan(2);
  });

  // Keyboard keys draws them as keys, which Layout names, and is remembered for the pad.
  await keys.click();
  await expect(up).toHaveClass(/\bkey\b/);
  await expect(keys).toHaveAttribute('aria-pressed', 'true');
  await expect(round).toHaveAttribute('aria-pressed', 'false');
  await expect(layout(page)).toHaveAttribute('title', 'Leverless, keyboard keys · PlayStation');
  await page.reload();
  await connect(page, [EDGE]);
  await expect(up).toHaveClass(/\bkey\b/);

  // Leverless, chosen again, keeps them as keys, and Layout shows it chosen; an arcade stick has
  // no toggle, and Round buttons draws them round again.
  await layout(page).click();
  await expect(menu.getByRole('button', { name: 'Leverless', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await menu.getByRole('button', { name: 'Leverless', exact: true }).click();
  await expect(up).toHaveClass(/\bkey\b/);
  await pickLayout(page, 'Arcade stick');
  await expect(toggle).toHaveCount(0);
  await pickLayout(page, 'Leverless');
  await round.click();
  await expect(up).toHaveClass(/\bround\b/);
  await expect(layout(page)).toHaveAttribute('title', 'Leverless · PlayStation');
});

test("a board's connection stands in its top left corner, level with the small buttons along its top", async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  // A wired stick, which its record says is on USB, and draws as an arcade stick.
  await connect(page, ['HORI Fighting Stick α (STANDARD GAMEPAD Vendor: 0f0d Product: 011c)']);
  const frame = page.locator('#stage .frame');
  const status = frame.locator('.pad-status');
  const guide = frame.locator('[data-control="guide"]');
  for (const name of ['Arcade stick', 'Leverless', 'Keyboard keys']) {
    if (name === 'Leverless') await pickLayout(page, name);
    if (name === 'Keyboard keys') await frame.getByRole('button', { name }).click();
    await expect(status.locator('[data-connection="usb"]')).toBeVisible();
    await settled(async () => {
      const drawing = (await frame.boundingBox())!;
      const at = (await status.boundingBox())!;
      const level = (await guide.boundingBox())!;
      expect(at.x - drawing.x).toBeLessThan(drawing.width / 10);
      expect(Math.abs(at.y + at.height / 2 - (level.y + level.height / 2))).toBeLessThan(2);
    });
  }
});

test("the Raw panel's edge sets its width, kept across reloads", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  const panel = page.locator('aside.panel');
  const edge = page.getByRole('separator', { name: 'Resize the details panel' });
  const width = async () => Math.round((await panel.boundingBox())!.width);
  const own = await width();
  /** Drags the edge across by `by` pixels, to the right where positive. */
  async function drag(by: number): Promise<void> {
    const at = (await edge.boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + 300];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y, { steps: 4 });
    await page.mouse.up();
  }
  // At the stage's end, its edge beside the stage: dragged towards the stage, it widens.
  await drag(-100);
  await expect.poll(width).toBe(own + 100);
  // The arrow keys move the edge a step, and Home takes the panel to its narrowest, 16rem.
  await edge.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(width).toBe(own + 116);
  await expect(edge).toHaveAttribute('aria-valuenow', String(own + 116));
  await page.keyboard.press('Home');
  await expect.poll(width).toBe(256);
  // Kept in this browser.
  await page.reload();
  await connect(page, [DUALSENSE]);
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await expect.poll(width).toBe(256);
  // A double-click gives it back its own width.
  await edge.dblclick();
  await expect.poll(width).toBe(own);
  // Narrower than 45em, shown over the stage below the control bar, it has no edge to drag and
  // its toggle stays uncovered to close it again.
  await page.setViewportSize({ width: 600, height: 768 });
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await expect(panel).toBeVisible();
  await expect(edge).toBeHidden();
  await page.getByRole('button', { name: 'Raw', exact: true }).click();
  await expect(panel).toBeHidden();
});

test('Get the Windows app waits for its download, even on Windows', async ({ browser }) => {
  const windows = await browser.newPage({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 }
  });
  await windows.goto('/');
  await expect(windows.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(windows.getByRole('button', { name: /Get the/ })).toHaveCount(0);
  await windows.close();
});

test('with no controller, the website says what padbench is, over an empty pad playing a demo', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  const empty = page.locator('[data-empty-pad]');
  await expect(empty).toBeVisible();
  // Clean H1 banner over the 12-column interactive standby workbench bento.
  const landing = page.locator('#stage [data-landing]');
  const title = landing.getByRole('heading', {
    level: 1,
    name: 'Online Gamepad & Controller Tester'
  });
  await expect(title).toBeVisible();
  await expect(landing).toContainText('Waiting for controller');
  const pad = (await empty.boundingBox())!;
  expect(pad.width).toBeGreaterThan(200);
  expect((await title.boundingBox())!.y).toBeLessThan(pad.y);
  // Preview switcher lets visitors inspect Xbox, PS5 and Switch Pro drawings.
  const switcher = landing.getByRole('group', { name: 'Preview layout' });
  await switcher.getByRole('button', { name: 'PS5' }).click();
  await expect(switcher.getByRole('button', { name: 'PS5' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await switcher.getByRole('button', { name: 'Switch' }).click();
  await expect(empty.locator('.pad-frame').last()).toBeVisible();
  await switcher.getByRole('button', { name: 'Xbox' }).click();
  // The four standby diagnostic cards sit beside the controller workbench.
  await expect(landing.locator('.wb-side .inst')).toHaveCount(4);
  const beforeH1 = (await title.boundingBox())!;
  const beforeSubBar = (await landing.locator('.sub-bar').boundingBox())!;
  await expect(heading(page)).toHaveCount(0);
  // With no pad there are no details, so neither the panel nor its Raw button shows.
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Raw', exact: true })).toHaveCount(0);
  // Connecting keeps the H1 banner, standalone .sub-bar and 2x2 workbench locked in place;
  // Raw starts hidden until toggled.
  await connect(page, [DUALSENSE]);
  await expect(empty).toHaveCount(0);
  await expect(landing).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  const afterH1 = (await page
    .locator('#stage')
    .getByRole('heading', { level: 1, name: 'Online Gamepad & Controller Tester' })
    .boundingBox())!;
  const afterSubBar = (await page.locator('#stage .sub-bar').boundingBox())!;
  expect(Math.abs(afterH1.y - beforeH1.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(afterSubBar.y - beforeSubBar.y)).toBeLessThanOrEqual(2);
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('#stage [data-tile="buttons"]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="sticks"]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="triggers"]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="rate"]')).toBeVisible();
  await expect(page.locator('#stage .pv-diag > .pv-cell')).toHaveCount(4);
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Raw', exact: true })).toBeVisible();
  // One pad: no All.
  await expect(page.getByRole('button', { name: /^All/ })).toHaveCount(0);
});

test("in a short window or a narrow one, the landing's cards never cover what to do", async ({
  page
}) => {
  await fakeGamepads(page);
  const main = page.locator('#stage [data-landing] .wb-main');
  const side = page.locator('#stage [data-landing] .wb-side');
  for (const [width, height] of [
    [1280, 500],
    [400, 700]
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(main).toBeVisible();
    await expect(side).toBeVisible();
    const [mBox, sBox] = await Promise.all([main.boundingBox(), side.boundingBox()]);
    if (width < 1024) {
      expect(mBox!.y + mBox!.height).toBeLessThanOrEqual(sBox!.y + 1);
    } else {
      expect(mBox!.x + mBox!.width).toBeLessThanOrEqual(sBox!.x + 1);
    }
    // No horizontal overflow at either size.
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflowX).toBe(0);
  }
});
