import { expect, test, type Locator, type Page } from '@playwright/test';
import { WHERE_TOOLS_WORK } from '../src/lib/help/entries';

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

/** Draws the chosen pad as a layout, and with a label set where one is given, from Layout's
 * choices. */
async function pickLayout(page: Page, name: string, labels?: string): Promise<void> {
  for (const choice of labels ? [name, labels] : [name]) {
    await layout(page).click();
    await page.locator('.menu:visible').getByRole('button', { name: choice, exact: true }).click();
  }
}

test('input chooses a controller unless the chosen one is in use, and All is chosen by hand', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);

  // All, four squares, is named for screen readers with the count.
  await expect(tabs(page)).toHaveText(['1 Sony', '2 XInput', '']);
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
  await expect(tabs(page)).toHaveText(['1 Sony', '2 USB Gamepad', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');

  // With no room for the brands, only places, each with its whole name for screen readers.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(2, id), XBOX);
  await expect(tabs(page)).toHaveText(['1', '2', '3', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');
  await expect(tabs(page).nth(2)).toHaveAccessibleName('3 XInput');
});

test("the top bar's divider stands only before the controllers' own, and tabs take the name's room on a phone", async ({
  page
}) => {
  // A phone's browser has no WebHID, so no "+".
  await page.addInitScript(() => delete (Navigator.prototype as { hid?: unknown }).hid);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeGamepads(page);
  await page.goto('/');
  const bar = page.locator('header.top');
  const name = bar.locator('.brand .name');
  const divider = bar.locator('.divider');

  // A lone pad has no tab, so nothing follows the logo and the name to set apart.
  await connect(page, [DUALSENSE]);
  await expect(name).toBeVisible();
  await expect(divider).toHaveCount(0);

  // With tabs, the logo stands alone, the name still read by screen readers, and the divider sets
  // it apart from them.
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(1, id), XBOX);
  await expect(tabs(page)).toHaveCount(3);
  await expect(name).toBeHidden();
  await expect(bar.getByRole('heading', { level: 1 })).toHaveText('PadBench');
  await expect(divider).toBeVisible();

  // On a computer the name stays beside the tabs.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(name).toBeVisible();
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
  const panel = page.getByRole('complementary', { name: 'Details' });
  const button = page.getByRole('button', { name: 'Details panel' });
  // Hidden by its button before All, the panel comes back with a pad chosen from its caption.
  await button.click();
  await expect(panel).toBeHidden();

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
  await expect(page.locator('ul.buttons li[data-control="south"] .name')).toHaveText('✕');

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
  await expect(lever).toHaveCSS('--x', '-1');
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('4');
  await press(page, 0, 14, false);
  await expect(page.locator('.stage [data-readout="numpad"]')).toHaveText('5');

  // Xbox's labels, in the drawing and the list alike.
  await pickLayout(page, 'Arcade stick', 'Xbox');
  await expect(layout(page)).toHaveAttribute('title', 'Arcade stick · Xbox');
  await expect(page.locator('ul.buttons li[data-control="south"] .name')).toHaveText('A');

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
  await expect(page.locator('ul.buttons li[data-control="south"] .name')).toHaveText('A');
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

test('the stick circles flank a wide stage, and sit below the drawing on a tall one', async ({
  page
}) => {
  await fakeGamepads(page);
  const boxes = async () => {
    const drawing = (await page.locator('.stage .live-pad').boundingBox())!;
    const circle = (await page.locator('.stick-circle').first().boundingBox())!;
    return { drawing, circle };
  };

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await connect(page, [XBOX]);
  await expect(page.locator('.stick-circle')).toHaveCount(2);
  let { drawing, circle } = await boxes();
  expect(circle.x + circle.width).toBeLessThanOrEqual(drawing.x + 1);

  // Taller than it is wide: the circles move under the drawing, which grows.
  const wide = drawing.width;
  await page.setViewportSize({ width: 1024, height: 1300 });
  await expect(page.locator('#stage')).toHaveClass(/\bbelow\b/);
  ({ drawing, circle } = await boxes());
  expect(circle.y).toBeGreaterThanOrEqual(drawing.y + drawing.height - 1);
  expect(drawing.width).toBeGreaterThan(wide);
});

test.describe('at 150% scaling', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5 });

  test('a stick circle is drawn round and whole when it needs a new canvas’s own width', async ({
    page
  }) => {
    // At its largest, 200 pixels, a circle needs 300 device pixels here, the width a new canvas
    // starts at, beside a height of 150.
    await fakeGamepads(page);
    await page.goto('/');
    await connect(page, [DUALSENSE]);
    const canvas = page.locator('[data-stick-circle="left"] canvas');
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
  expect(await selectable(page.locator('ul.buttons li[data-control="south"] .name').first())).toBe(
    true
  );
});

test("from 45em the details panel is docked beside the stage, headed by the pad's name and tools", async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.getByRole('complementary', { name: 'Details' });
  await expect(panel).toBeVisible();
  // Beside the stage, level with it, not over it.
  const box = (await panel.boundingBox())!;
  const stage = (await page.locator('#stage').boundingBox())!;
  expect(box.y).toBe(stage.y);
  expect(stage.x + stage.width).toBeLessThanOrEqual(box.x + 1);
  // The pad's name heads the stage, with nothing under it that the drawing or What it is says
  // already, and its tools at the heading's end, in a small bar no wider than what it holds.
  await expect(heading(page).locator('.name')).toHaveText('Sony DualSense');
  await expect(heading(page).locator('.about')).toHaveCount(0);
  const bar = page.locator('#stage .pad-tools');
  await expect(bar.getByRole('button', { name: 'Light', exact: true })).toBeVisible();
  const name = (await heading(page).boundingBox())!;
  const tools = (await bar.boundingBox())!;
  expect(tools.x).toBeGreaterThan(name.x + name.width);
  expect(Math.abs(tools.x + tools.width - (stage.x + stage.width))).toBeLessThan(24);
  expect(tools.width).toBeLessThan(stage.width * 0.6);
  // The Buttons tile opens the Controller tab at the pad's buttons, and the name at what it is, at
  // the tab's top.
  const controller = page.getByRole('tab', { name: 'Controller' });
  const body = panel.locator('#details-tab');
  const scrolled = () => body.evaluate((element) => element.scrollTop);
  await page.getByRole('tab', { name: 'Timing' }).click();
  await page.locator('[data-tile="buttons"] .title').click();
  await expect(controller).toHaveAttribute('aria-selected', 'true');
  await expect.poll(scrolled).toBeGreaterThan(0);
  const buttons = (await panel.getByRole('heading', { name: 'Buttons' }).boundingBox())!;
  expect(buttons.y - (await body.boundingBox())!.y).toBeCloseTo(12, -1);
  await heading(page).getByRole('button', { name: 'Sony DualSense' }).click();
  await expect(controller).toHaveAttribute('aria-selected', 'true');
  await expect.poll(scrolled).toBe(0);
  // The top bar's button hides it; it has no close button of its own.
  await expect(panel.getByRole('button', { name: /Close/ })).toHaveCount(0);
});

test("the details' tabs show their names, or where those have no room, their icons alone", async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const tabs = page.getByRole('tablist', { name: 'Details' }).getByRole('tab');
  const names = ['Controller', 'Timing', 'Sticks', 'Motion', 'Debug'];
  // All five, Debug among them, have room for their names, each under its icon.
  await expect(tabs).toHaveText(names);
  for (const tab of await tabs.all()) await expect(tab.locator('svg')).toHaveCount(1);

  // Names as long as some languages' leave the icons alone, each still named, in its tooltip too.
  // The rule goes in through the CSSOM, which the page's security policy allows, unlike a tag.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#details .tab, #details [role="tab"] { font-size: 24px }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await expect(tabs).toHaveText(['', '', '', '', '']);
  for (const [i, name] of names.entries()) {
    await expect(tabs.nth(i)).toHaveAccessibleName(name);
    await expect(tabs.nth(i)).toHaveAttribute('title', name);
  }
  const row = (await page.locator('#details .tabs').boundingBox())!;
  const last = (await tabs.last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(row.x + row.width);
  await page.getByRole('tab', { name: 'Timing' }).click();
  await expect(page.getByRole('tab', { name: 'Timing' })).toHaveAttribute('aria-selected', 'true');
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

  await sections.getByRole('button', { name: 'Controller' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible();
  // The stage's heading stays over the smaller drawing, its tools under the name, as icons, so a
  // long name keeps the stage's width; and the top bar has no panel button.
  const light = page.locator('#stage').getByRole('button', { name: 'Light', exact: true });
  await expect(light).toBeVisible();
  const name = (await heading(page).boundingBox())!;
  const tools = (await light.boundingBox())!;
  expect(tools.y).toBeGreaterThanOrEqual(name.y + name.height);
  expect(tools.width).toBeLessThan(48);
  await expect(page.getByRole('button', { name: 'Details panel' })).toBeHidden();

  // Beside the logo, which stands alone, the tabs have room for their brands, and screen readers
  // hear the whole name.
  await expect(tabs(page)).toHaveText(['1 Sony', '2 XInput', '']);
  await expect(tabs(page).nth(0)).toHaveAccessibleName('1 Sony DualSense');
  await expect(tabs(page).nth(1)).toHaveAccessibleName(/^2 XInput/);
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('XInput');

  // All shows no details, so the tabs along the bottom shrink to the Overview and More.
  await page.getByRole('button', { name: 'All 2' }).click();
  await expect(sections.getByRole('button')).toHaveText(['Overview', 'More']);
  await expect(sections.getByRole('button', { name: 'Overview' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page
    .locator('.stage figcaption')
    .getByRole('button', { name: /XInput/ })
    .click();
  await expect(sections.getByRole('button', { name: 'Controller' })).toBeVisible();

  // More: the mode, High contrast and the language share a row, and the rest are ordinary rows,
  // not tall like the tabs.
  await sections.getByRole('button', { name: 'More' }).click();
  const more = sections.locator('.menu');
  const auto = (await more.getByRole('button', { name: 'Auto' }).boundingBox())!;
  const language = (await more.getByRole('combobox').boundingBox())!;
  expect(Math.abs(auto.y + auto.height / 2 - (language.y + language.height / 2))).toBeLessThan(4);
  const about = (await more.getByRole('button', { name: 'About' }).boundingBox())!;
  expect(about.height).toBeLessThan(48);
});

test.describe('on a touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('More holds Settings, whose controls a finger can hit, and every row is as tall', async ({
    page,
    browserName
  }) => {
    // Firefox has no mobile emulation, so its pointer stays a mouse.
    test.skip(browserName === 'firefox', 'no mobile emulation');
    await page.goto('/');
    await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
    const sections = page.getByRole('navigation', { name: 'Sections' });
    await sections.getByRole('button', { name: 'More' }).tap();
    const more = sections.locator('.menu');
    // The small controls are in Settings rather than in the menu.
    await expect(more.getByRole('button', { name: 'Auto' })).toHaveCount(0);
    for (const name of ['Settings', 'Feedback', 'About', 'Privacy']) {
      const row = (await more.getByRole('button', { name }).boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(48);
    }

    await more.getByRole('button', { name: 'Settings' }).tap();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings).toBeVisible();
    for (const control of [
      settings.getByRole('button', { name: 'Dark' }),
      settings.getByRole('button', { name: 'High contrast' }),
      settings.getByRole('combobox', { name: 'Language' })
    ]) {
      // Measured once the dialog has finished opening, which grows it from a line.
      await expect
        .poll(async () => (await control.boundingBox())?.height ?? 0)
        .toBeGreaterThanOrEqual(48);
    }
    await settings.getByRole('button', { name: 'Dark' }).tap();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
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
  // Its players have chosen it already, so the stage asks for a pad, with no landing.
  await expect(page.locator('#stage')).toContainText('Connect a controller and press any button.');
  await expect(page.locator('[data-landing]')).toHaveCount(0);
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

test('a pad drawn by a guess says so, and "Not now" hides it from then on', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  // Ids no list or record knows, and a common name: the pad drawing is a guess.
  await connect(page, [UNKNOWN]);
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);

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
  await expect(chosen(page)).toBeVisible();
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
  await expect(page.locator('ul.buttons li[data-control="south"] .name')).toHaveText('✕');
  // A PS4 pad prints Share where the DualSense prints Create.
  await expect(page.locator('ul.buttons li[data-control="back"] .name')).toHaveText('Share');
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
  await expect(page.locator('ul.buttons li[data-control="south"] .name')).toHaveText('B');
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

test('Vibrate is offered where it can run, and the Controller tab lists what padbench reaches', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, XBOX]);
  const toolbar = page.locator('#stage .pad-tools');
  const vibrate = toolbar.getByRole('button', { name: 'Vibrate' });
  const tab = page.locator('article.controller');
  const feature = (name: string) => tab.locator(`[data-feature="${name}"]`);
  const useWebHid = tab.locator('[data-features-webhid]');
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  // The fakes have no actuator, as a browser without one. On the PlayStation stage, where the
  // browser has WebHID, which could rumble a DualSense and set its lights and triggers, Vibrate is
  // there to choose it, as Light is, and the tab lists all three through WebHID, with Use WebHID;
  // where the browser has no WebHID, it lists none of them.
  const hid = await page.evaluate(() => 'hid' in navigator);
  await expect(toolbar.getByRole('button', { name: 'Light', exact: true })).toBeVisible();
  if (hid) {
    await expect(vibrate).toHaveAttribute('aria-pressed', 'false');
    await expect(feature('vibrate')).toHaveText('A voice coil in each grip, through WebHID');
    await expect(feature('light')).toHaveText('Light bar and player lights, through WebHID');
    await expect(feature('triggers')).toHaveText('Adaptive L2 and R2, through WebHID');
    await expect(useWebHid).toHaveText('Use WebHID');
  } else {
    await expect(vibrate).toHaveCount(0);
    await expect(tab.locator('[data-feature]')).toHaveCount(0);
    await expect(useWebHid).toHaveCount(0);
  }
  // WebHID cannot rumble an Xbox pad either, so for one the browser cannot rumble, nothing is
  // listed: no Vibrate, and no Light, since Windows runs an Xbox pad's light.
  await tabs(page).nth(1).click();
  await expect(vibrate).toHaveCount(0);
  // Under the list, a link to Help's table of which tests and tools work where, in a new tab, so
  // what is left out can be looked up.
  const where = tab.locator('[data-what-works-where]');
  await expect(where).toHaveText('What works where');
  await expect(where).toHaveAttribute('target', '_blank');
  expect(await where.evaluate((a) => (a as HTMLAnchorElement).href)).toMatch(
    new RegExp(`${WHERE_TOOLS_WORK}$`)
  );
  await expect(toolbar.getByRole('button', { name: 'Light' })).toHaveCount(0);
  await expect(tab.locator('[data-feature]')).toHaveCount(0);
  await expect(useWebHid).toHaveCount(0);

  // The Xbox pad gets an actuator that lists the rumble among its effects, as Chrome gives one.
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
          }
        };
      },
      [effects, result] as const
    );
  await actuator(['dual-rumble'], 'complete');
  await tabs(page).nth(0).click();
  await tabs(page).nth(1).click();
  await expect(feature('vibrate')).toHaveText('Each motor on its own, then both');
  await expect(feature('vibrate')).toHaveAttribute('data-reach', 'here');
  await vibrate.click();
  // The vibration test: the left motor alone, the strong one, then the right, the weak one, then
  // both, each for half a second.
  const effect = (strongMagnitude: number, weakMagnitude: number) => [
    'dual-rumble',
    { duration: 500, startDelay: 0, strongMagnitude, weakMagnitude }
  ];
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { rumbled: unknown[] }).rumbled))
    .toEqual([effect(0.8, 0), effect(0, 0.8), effect(0.8, 0.8)]);
  await expect(toolbar.locator('.said')).toBeEmpty();

  // An actuator that lists no rumble cannot vibrate the pad, and nor can one that refuses to: a
  // refusal takes Vibrate away, says the rumble did not take, and the tab no longer lists it.
  await actuator([], 'complete');
  await tabs(page).nth(0).click();
  await tabs(page).nth(1).click();
  await expect(vibrate).toHaveCount(0);
  await actuator(['dual-rumble'], 'not-supported');
  await tabs(page).nth(0).click();
  await tabs(page).nth(1).click();
  await vibrate.click();
  await expect(vibrate).toHaveCount(0);
  await expect(toolbar.locator('.failed[role="status"]')).toHaveText(
    'The controller did not take the rumble. Try again, or reconnect it.'
  );
  await expect(feature('vibrate')).toHaveCount(0);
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
  const vibrate = page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' });
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // Read now through the Gamepad API, which can rumble it: Vibrate opens the motor test there,
  // with no switch to WebHID.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await page.getByRole('tab', { name: 'Timing', exact: true }).click();
  await vibrate.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  const left = page.locator('[data-motor-card="left"]');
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
  await expect(page.locator('#stage .pad-tools .said')).toBeEmpty();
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
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' }).click();
  const left = page.locator('[data-motor-card="left"]');
  const play = left.locator('[data-play]');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  // Its strength moved partway through, the four seconds count from then, so it plays on past
  // the first four.
  await page.waitForTimeout(2500);
  await left.locator('[data-strength]').press('ArrowRight');
  await page.waitForTimeout(2500);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  // Then it stops by itself, by the actuator's reset, and the pad still takes the test.
  await expect(play).toHaveAttribute('aria-pressed', 'false', { timeout: 4000 });
  const played = await page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  expect(played.at(-1)).toEqual(['reset']);
  await expect(left.locator('[data-play]')).toBeEnabled();
  await expect(page.locator('#stage .row > .said')).toBeEmpty();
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
  const tools = page.locator('#stage .pad-tools');
  const vibrate = tools.getByRole('button', { name: 'Vibrate' });
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // No light panel, since Windows runs the guide light.
  await expect(tools.getByRole('button', { name: 'Light' })).toHaveCount(0);
  await vibrate.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  const left = page.locator('[data-motor-card="left"]');
  const grip = left.locator('[data-motor-part="grip"]');
  const trigger = left.locator('[data-motor-part="trigger"]');
  await expect(trigger.getByRole('heading')).toHaveText('LT');
  await expect(
    page.locator('[data-motor-card="right"] [data-motor-part="trigger"]').getByRole('heading')
  ).toHaveText('RT');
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

  // On a phone, one panel under the drawing, whose Both plays both triggers at once.
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = page.locator('[data-motor-test-panel]');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Both', exact: true }).click();
  await expect(panel.locator('[data-motor-part="trigger"]').getByRole('heading')).toHaveText(
    'LT and RT'
  );
  await panel.locator('[data-motor-part="trigger"] [data-play]').click();
  await expect
    .poll(async () => (await played()).at(-1))
    .toEqual([
      'trigger-rumble',
      { ...rumble, strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 0.5, rightTrigger: 0.5 }
    ]);
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-motors', 'both-trigger');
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
  const vibrate = page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' });
  await vibrate.click();
  const right = page.locator('[data-motor-card="right"]');
  await expect(right.locator('[data-no-triggers="bluetooth"]')).toHaveText(
    'Over Bluetooth, Windows leaves the trigger motors still: connect the pad by its cable to feel them.'
  );
  await expect(right.locator('[data-motor-part="grip"] [data-play]')).toBeVisible();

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
  await plain.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' }).click();
  await expect(plain.locator('[data-motor-card="left"] [data-no-triggers="browser"]')).toHaveText(
    'This browser cannot play the trigger motors. Chrome and Edge play them, on Windows and on a Mac.'
  );
  await windows.close();
  await other.close();
});

test("the details panel's button hides and shows it at every width", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.locator('aside.panel');
  const toggle = page.locator('header.top').getByRole('button', { name: 'Details panel' });
  await expect(panel).toBeVisible();
  const narrow = (await page.locator('#stage').boundingBox())!.width;
  await toggle.click();
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // The stage takes the panel's column.
  expect((await page.locator('#stage').boundingBox())!.width).toBeGreaterThan(narrow + 200);
  await toggle.click();
  await expect(panel).toBeVisible();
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

test('with no controller, the website says what padbench is over an empty pad', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  const empty = page.locator('[data-empty-pad]');
  await expect(empty).toBeVisible();
  // What padbench is, and how to bring a pad onto the screen.
  const landing = page.locator('#stage [data-landing]');
  await expect(
    landing.getByRole('heading', { name: 'Test and measure everything in your browser' })
  ).toBeVisible();
  await expect(landing).toContainText('on PlayStation, Xbox and Nintendo controllers');
  await expect(landing).toContainText('Connect a controller by USB or Bluetooth');
  expect((await empty.boundingBox())!.width).toBeGreaterThan(200);
  // An outline only: no trigger's fill shows where the shoulders, see-through here, overlap it.
  const rises = empty.locator('.rise');
  expect(await rises.count()).toBeGreaterThan(0);
  for (const rise of await rises.all()) await expect(rise).toBeHidden();
  // It is above the outline, and the tiles wait under it, each saying what it will show.
  const prompt = (await page.locator('#stage .prompt').boundingBox())!;
  expect(prompt.y).toBeLessThan((await empty.boundingBox())!.y);
  const waiting = page.locator('[data-tiles-waiting] .tile');
  await expect(waiting).toHaveCount(3);
  await expect(waiting.first()).toContainText('any that registered twice from one press');
  await expect(waiting.first()).not.toContainText('—');
  await expect(heading(page)).toHaveCount(0);
  // The panel says what each tab will show, the open one marked.
  const about = page.getByRole('region', { name: 'What each tab shows' });
  await expect(about.locator('dt')).toHaveText(['Controller', 'Timing', 'Sticks', 'Motion']);
  await expect(about.locator('.current dt')).toHaveText('Controller');
  await expect(about).toContainText('WebHID reads a pad report by report');
  // It goes as a pad comes, named at the stage's head, and the tiles fill in.
  await connect(page, [DUALSENSE]);
  await expect(empty).toHaveCount(0);
  await expect(landing).toHaveCount(0);
  await expect(about).toHaveCount(0);
  await expect(page.locator('[data-tiles-waiting]')).toHaveCount(0);
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('#stage [data-tile]')).toHaveCount(3);
  // One pad: no All.
  await expect(page.getByRole('button', { name: /^All/ })).toHaveCount(0);
});
