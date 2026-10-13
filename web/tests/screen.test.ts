import { expect, test, type Locator, type Page } from '@playwright/test';
import { WHERE_TOOLS_WORK } from '../src/lib/help/entries';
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
 * given, from the label sets on the drawing. */
async function pickLayout(page: Page, name: string, labels?: string): Promise<void> {
  await layout(page).click();
  await page.locator('.menu:visible').getByRole('button', { name, exact: true }).click();
  if (labels) await labelSets(page).getByRole('button', { name: labels, exact: true }).click();
}

/** The label sets on the chosen pad's drawing. */
function labelSets(page: Page) {
  return page.locator('#stage .frame').getByRole('group', { name: 'Labels', exact: true });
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
    await expect(chosen(page)).toBeAttached();
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
    });
    expect(overflow).toEqual([0, 0]);
  });
}

test('the stick circles are in the Sticks card, under the drawing, never one at each side', async ({
  page
}) => {
  await fakeGamepads(page);
  // A pad with only Sticks and Buttons, as the Gamepad API reads every pad, has them under the
  // drawing: two to a row where two fit side by side, Sticks beside Buttons and as tall, its circles
  // over its figures; one under another, at the figures' sides. Beside the drawing is for a pad
  // with Polling rate or Motion too (controllers.test.ts).
  for (const [viewport, place] of [
    [{ width: 1366, height: 768 }, 'paired'],
    [{ width: 1024, height: 1300 }, 'paired'],
    [{ width: 900, height: 1000 }, 'under']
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
    for (const circle of [left!, right!]) {
      expect(circle.y).toBeGreaterThanOrEqual(drawing!.y + drawing!.height - 1);
      if (place !== 'under') expect(circle.y + circle.height).toBeLessThanOrEqual(figures!.y + 1);
    }
    if (place === 'paired') {
      expect(sticks!.x + sticks!.width).toBeLessThanOrEqual(buttons!.x);
      expect(Math.abs(sticks!.y - buttons!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(sticks!.height - buttons!.height)).toBeLessThanOrEqual(1);
      // In the stage's middle, each card 19rem wide at the scale the cards stand at, rather than
      // stretched to its ends, the drawing's room reaching down to them, the gap between the
      // stage's rows apart, and the drawing no wider than the two. At the stage's foot, where the
      // drawing takes all the height they leave; or where the stage has room to spare, as on the
      // tall window, with the cards grown, here as far as the stage's width lets them, and what
      // is left as much over the drawing as under them.
      const room = (await page.locator('.stage .drawing').boundingBox())!;
      const frame = (await page.locator('.stage .frame').boundingBox())!;
      expect(sticks!.y - (room.y + room.height)).toBeCloseTo(10, 0);
      expect(frame.width).toBeLessThanOrEqual(buttons!.x + buttons!.width - sticks!.x + 1);
      const stage = await page.locator('#stage').evaluate((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          middle: box.x + box.width / 2,
          bottom: box.bottom,
          foot: box.bottom - parseFloat(style.paddingBlockEnd),
          head: element.querySelector(':scope > .head')!.getBoundingClientRect().bottom,
          scale: Number(style.getPropertyValue('--scale')) || 1,
          scrolls: element.scrollHeight > element.clientHeight
        };
      });
      expect(stage.scrolls).toBe(false);
      expect(sticks!.width / stage.scale).toBeCloseTo(19 * 16, 0);
      expect(buttons!.width / stage.scale).toBeCloseTo(19 * 16, 0);
      if (viewport.height === 768) {
        expect(stage.scale).toBe(1);
        expect(Math.abs(sticks!.y + sticks!.height - stage.foot)).toBeLessThanOrEqual(1);
      } else {
        expect(stage.scale).toBeGreaterThan(1);
        const over = room.y - stage.head;
        const under = stage.bottom - (sticks!.y + sticks!.height);
        expect(over).toBeGreaterThan(20);
        expect(Math.abs(over - under)).toBeLessThanOrEqual(2);
      }
      expect(Math.abs((sticks!.x + buttons!.x + buttons!.width) / 2 - stage.middle)).toBeLessThan(
        2
      );
    } else if (place === 'under') {
      expect(left!.x + left!.width).toBeLessThanOrEqual(figures!.x + 1);
      expect(right!.x).toBeGreaterThanOrEqual(figures!.x + figures!.width - 1);
    }
    // The left stick's on the left, as on the pad.
    expect(left!.x).toBeLessThan(right!.x);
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
  // The name opens the Controller tab at what the pad is, at the tab's top.
  const controller = page.getByRole('tab', { name: 'Controller' });
  const body = panel.locator('#details-tab');
  const scrolled = () => body.evaluate((element) => element.scrollTop);
  await page.getByRole('tab', { name: 'Raw' }).click();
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
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const tabs = page.getByRole('tablist', { name: 'Details' }).getByRole('tab');
  const names = ['Controller', 'Raw'];
  // Both have room for their names, each under its icon.
  await expect(tabs).toHaveText(names);
  for (const tab of await tabs.all()) await expect(tab.locator('svg')).toHaveCount(1);

  // Names as long as some languages' leave the icons alone, each still named, in its tooltip too.
  // The rule goes in through the CSSOM, which the page's security policy allows, unlike a tag.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#details .tab, #details [role="tab"] { font-size: 72px }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await expect(tabs).toHaveText(names.map(() => ''));
  for (const [i, name] of names.entries()) {
    await expect(tabs.nth(i)).toHaveAccessibleName(name);
    await expect(tabs.nth(i)).toHaveAttribute('title', name);
  }
  const row = (await page.locator('#details .tabs').boundingBox())!;
  const last = (await tabs.last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(row.x + row.width);
  await page.getByRole('tab', { name: 'Raw' }).click();
  await expect(page.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true');
});

test("a phone's menu holds the details' tabs and the settings, over the drawing", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await phoneBrowser(page);
  await fakeGamepads(page);
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const drawer = page.locator('.phone-menu .drawer');
  const tablist = drawer.getByRole('tablist');
  const tab = (name: string) => drawer.getByRole('tab', { name, exact: true });
  const mode = drawer.getByRole('group', { name: 'Mode' });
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
  // No status bar, no details panel and no panel button: what they would hold is in the menu.
  await expect(page.locator('footer.status')).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Details panel' })).toBeHidden();
  await expect(page.locator('.stage .live-pad')).toBeVisible();
  // The menu's button stands in the middle of the top bar's height.
  const [bar, button] = await Promise.all(
    [page.locator('header.top'), menu].map(async (locator) => (await locator.boundingBox())!)
  );
  expect(Math.abs(button.y + button.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(1);
  // The pad's tools stand beside its name, as icons, where they fit.
  const light = page.locator('#stage').getByRole('button', { name: 'Light', exact: true });
  const name = (await heading(page).boundingBox())!;
  const tools = (await light.boundingBox())!;
  expect(tools.y).toBeLessThan(name.y + name.height);
  expect(tools.width).toBeLessThan(48);

  // With a controller, three tabs of one width, each an icon beside its name: the details'
  // Controller and Raw, then Settings; it opens at Controller, over the drawing.
  await menu.click();
  await expect(tablist.getByRole('tab')).toHaveText(['Controller', 'Raw', 'Settings']);
  await expect(tab('Controller')).toHaveAttribute('aria-selected', 'true');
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
  // The pad's name opens it at Controller, as it opens the docked panel's.
  await heading(page).locator('.name').click();
  await expect(drawer).toBeVisible();
  await expect(tab('Controller')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // Beside the logo, which stands alone, the tabs have room for their brands, and screen readers
  // hear the whole name.
  await expect(tabs(page)).toHaveText(['1 Sony', '2 XInput', '']);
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
  await expect(tab('Controller')).toBeVisible();

  // Settings: the mode, High contrast and the language, and the rest, ordinary rows where the
  // pointer is a mouse.
  await tab('Settings').click();
  await expect(mode).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'High contrast' })).toBeVisible();
  await expect(drawer.getByRole('combobox', { name: 'Language' })).toBeVisible();
  for (const row of ['Help', 'Feedback', 'About', 'Privacy']) {
    await expect(drawer.getByRole('button', { name: row, exact: true })).toBeVisible();
  }
  const about = (await drawer.getByRole('button', { name: 'About' }).boundingBox())!;
  expect(about.height).toBeLessThan(48);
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

  // An iPhone 15 with them tucked away holds the drawing, Buttons and Sticks, in that order, with
  // nothing left to scroll; a standard pad's buttons take two rows.
  await page.setViewportSize({ width: 393, height: 790 });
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
  expect((await overflow()).down).toBe(0);
  const rows = await page
    .locator('#stage ul.buttons > li')
    .evaluateAll((tiles) => new Set(tiles.map((tile) => tile.getBoundingClientRect().top)).size);
  expect(rows).toBe(2);
});

/** Opens the pad tools' Games and gives where its list stands, its left and right edges. */
async function testsMenu(page: Page): Promise<[number, number]> {
  await page.locator('#stage').getByRole('button', { name: 'Games', exact: true }).click();
  const list = page
    .locator('.menu-wrap', { has: page.locator('[data-tests-menu]') })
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
  // An iPhone SE, its text set larger, which the page follows: Games ends further from the
  // screen's end than its list is wide, so the list, opening towards the start, moves along.
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/');
  await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
  await connect(page, [DUALSENSE]);
  const [left, right] = await testsMenu(page);
  expect(left).toBeGreaterThanOrEqual(8 - 0.5);
  expect(right).toBeLessThanOrEqual(375 - 8 + 0.5);
});

test("a narrow window on a computer keeps the pad's tools, the source's segments among them, on the screen", async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  await expect(page.locator('#stage').getByRole('button', { name: 'WebHID' })).toBeVisible();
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
      sheet.getByRole('button', { name: 'Dark' }),
      sheet.getByRole('button', { name: 'High contrast' }),
      sheet.getByRole('combobox', { name: 'Language' }),
      ...['Help', 'Feedback', 'About', 'Privacy'].map((name) =>
        sheet.getByRole('button', { name, exact: true })
      )
    ]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await sheet.getByRole('button', { name: 'Dark' }).tap();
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

    // With larger text the tools stand under the name, at the stage's start, and Games' list,
    // opening towards the start, moves along to stay on the screen.
    await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
    const [left, right] = await testsMenu(page);
    expect(left).toBeGreaterThanOrEqual(8 - 0.5);
    expect(right).toBeLessThanOrEqual(734 - 8 + 0.5);
    await page.keyboard.press('Escape');
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));

    // The name opens the menu at Controller, over the drawing, scrolling inside where it is taller
    // than the screen leaves, so the page stays one screen.
    await heading(page).locator('.name').tap();
    const drawer = page.locator('.phone-menu .drawer');
    await expect(drawer.getByRole('tab', { name: 'Controller', exact: true })).toHaveAttribute(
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

test('What it is says how the pad is drawn, and its Change opens the choices Layout does', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [UNKNOWN, DUALSENSE]);
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const row = page.locator('article.controller [data-layout]');
  const name = row.locator('[data-layout-name]');
  await expect(name).toHaveText('Pad · Xbox');

  // A choice there draws the pad so on the stage too, as one in the pad tools' Layout does.
  const change = row.getByRole('button', { name: 'Change layout' });
  await change.click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Fight pad', exact: true })
    .click();
  await expect(name).toHaveText('Fight pad · Xbox');
  await expect(layout(page)).toHaveAttribute('title', 'Fight pad · Xbox');
  // The label sets are on the drawing, not among the choices, and the row names the one chosen.
  await change.click();
  await expect(page.locator('.menu:visible').getByRole('group', { name: 'Labels' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await labelSets(page).getByRole('button', { name: 'PlayStation', exact: true }).click();
  await expect(name).toHaveText('Fight pad · PlayStation');
  await expect(layout(page)).toHaveAttribute('title', 'Fight pad · PlayStation');

  // A pad drawn as itself has no Layout, here as in the pad tools.
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await expect(page.locator('article.controller [data-layout]')).toHaveCount(0);
});

test('an XInput pad nobody chose a layout for is asked which it is, until one is chosen', async ({
  page
}) => {
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [XBOX]);
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const ask = page.locator('article.controller [data-layout-ask]');
  await expect(ask).toHaveText('A stick or a leverless board? Choose its layout.');
  // Pad, as it is drawn already, answers it too.
  await page
    .locator('article.controller [data-layout]')
    .getByRole('button', { name: 'Change layout' })
    .click();
  await page.locator('.menu:visible').getByRole('button', { name: 'Pad', exact: true }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('article.controller [data-layout-name]')).toHaveText('Pad · Xbox');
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
  const useWebHid = tab.locator('[data-source]').getByRole('button', { name: 'Use WebHID' });
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  // The fakes have no actuator, as a browser without one. On the PlayStation stage, where the
  // browser has WebHID, which could rumble a DualSense and set its lights and triggers, Vibrate is
  // there to choose it, as Light is, and the tab lists all three through WebHID, which Use WebHID,
  // beside the source, reaches; where the browser has no WebHID, it lists none of them.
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
  await page.getByRole('tab', { name: 'Raw', exact: true }).click();
  await vibrate.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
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
  const tools = page.locator('#stage .pad-tools');
  const vibrate = tools.getByRole('button', { name: 'Vibrate' });
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // No light card, since Windows runs the guide light.
  await expect(tools.getByRole('button', { name: 'Light' })).toHaveCount(0);
  await vibrate.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  // One card, a row for each grip's motor and each trigger's, the triggers named by the pad's
  // labels.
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

  // In a window as narrow as a phone's, the same card, first under the drawing, over the other
  // cards.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card).toBeVisible();
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;
  expect(await top(card)).toBeLessThan(await top(page.locator('#stage [data-tile="buttons"]')));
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
  const vibrate = page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' });
  await vibrate.click();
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
  await plain.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' }).click();
  await expect(plain.locator('[data-motor-test] [data-no-triggers="browser"]')).toHaveText(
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

  // Narrower than 45em, the computer's layout stays, the status bar and all, with no page
  // scroll, and the stage keeps the window's width: the panel shows over the stage's end, which
  // keeps its width, only once its button, or the pad's name, asks.
  await page.setViewportSize({ width: 600, height: 800 });
  const stage = page.locator('#stage');
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect((await stage.boundingBox())!.width).toBe(600);
  await expect(page.locator('footer.status')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
  const scroll = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
    });
  expect(await scroll()).toEqual([0, 0]);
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
  await expect(page.getByRole('tab', { name: 'Controller', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  expect(await scroll()).toEqual([0, 0]);
  // Wider again, it is docked as its button left it there.
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(panel).toBeVisible();
  expect((await stage.boundingBox())!.width).toBeLessThan(1366 - 200);
});

test('the tools that read a pad stand apart from those that write to it, where both show', async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE, UNKNOWN]);
  // A DualSense's Games, then a line, then Light and Triggers.
  const tools = page.locator('#stage .pad-tools');
  const line = tools.locator('.divider');
  await expect(line).toHaveCount(1);
  const [games, between, light] = await Promise.all([
    tools.getByRole('button', { name: 'Games', exact: true }).boundingBox(),
    line.boundingBox(),
    tools.getByRole('button', { name: 'Light', exact: true }).boundingBox()
  ]);
  expect(between!.x).toBeGreaterThanOrEqual(games!.x + games!.width);
  expect(between!.x + between!.width).toBeLessThanOrEqual(light!.x);
  // A pad nothing here writes to has Layout and Games alone, with no line after them.
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('USB Gamepad');
  await expect(tools.getByRole('button', { name: 'Games', exact: true })).toBeVisible();
  await expect(line).toHaveCount(0);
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
  // Drawn as a pad, it has none, and its sticks have their card: Games has the check, under its
  // heading, after the games.
  await expect(page.locator('#stage [data-tile="buttons"]')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(sticks).toBeVisible();
  const buttons = page.locator('#stage [data-tile="buttons"]');
  /** Whether a card stands in the Sticks card's place: at Buttons' start, level with it and as
   * wide, the two as large as the stage lets them be. */
  const inPlace = async (part: Locator) => {
    const [at, beside] = await Promise.all([part.boundingBox(), buttons.boundingBox()]);
    return (
      at!.x + at!.width <= beside!.x &&
      Math.abs(at!.y - beside!.y) < 2 &&
      Math.abs(at!.width - beside!.width) < 2
    );
  };
  expect(await inPlace(sticks)).toBe(true);
  await page.locator('#stage').getByRole('button', { name: 'Games', exact: true }).click();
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

test('the label sets stand on the drawing, centred on its top edge, on a pad as on a board, not in Layout', async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [UNKNOWN, DUALSENSE]);
  const frame = page.locator('#stage .frame');
  const sets = labelSets(page);
  // Drawn as a pad, its label sets stand above its body, the one drawn chosen, and Layout lists
  // only the layouts.
  await expect(sets.getByRole('button', { name: 'Xbox', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await layout(page).click();
  await expect(page.locator('.menu:visible').getByRole('group', { name: 'Labels' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  const onTop = () =>
    settled(async () => {
      const drawing = (await frame.boundingBox())!;
      const at = (await sets.boundingBox())!;
      expect(Math.abs(at.x + at.width / 2 - (drawing.x + drawing.width / 2))).toBeLessThan(2);
      expect(Math.abs(at.y - drawing.y)).toBeLessThan(1);
    });
  await onTop();

  // A set chosen draws the pad with its labels, which Layout names.
  await sets.getByRole('button', { name: 'PlayStation', exact: true }).click();
  await expect(firstLabel(page)).toHaveText('✕');
  await expect(layout(page)).toHaveAttribute('title', 'Pad · PlayStation');

  // On a board, on its case's rim, above its small buttons.
  await pickLayout(page, 'Arcade stick');
  await onTop();

  // A pad drawn as itself prints its own labels, and has none.
  await tabs(page).nth(1).click();
  await expect(chosen(page)).toHaveText('DualSense Wireless Controller');
  await expect(sets).toHaveCount(0);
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

test("the details panel's edge sets its width, and its button moves it to the stage's other side, both kept", async ({
  page
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeGamepads(page);
  await page.goto('/');
  await connect(page, [DUALSENSE]);
  const panel = page.locator('aside.panel');
  const stage = page.locator('#stage');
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
  await expect.poll(width).toBe(256);
  // A double-click gives it back its own width.
  await edge.dblclick();
  await expect.poll(width).toBe(own);
  // Moved to the stage's start, its edge beside the stage again: dragged to the right, it widens.
  await page.getByRole('button', { name: 'Move the panel to the left' }).click();
  const [moved, beside] = await Promise.all([panel.boundingBox(), stage.boundingBox()]);
  expect(moved!.x + moved!.width).toBeLessThanOrEqual(beside!.x + 1);
  await drag(60);
  await expect.poll(width).toBe(own + 60);
  // Kept too, its button now moving it back.
  await page.reload();
  await connect(page, [DUALSENSE]);
  await expect(page.getByRole('button', { name: 'Move the panel to the right' })).toBeVisible();
  expect((await panel.boundingBox())!.x).toBeLessThan((await stage.boundingBox())!.x);
  expect(await width()).toBe(own + 60);
  // Narrower than 45em, shown over the stage, it stands on the side it was moved to, and has no
  // edge to drag.
  await page.setViewportSize({ width: 600, height: 768 });
  await page.locator('header.top').getByRole('button', { name: 'Details panel' }).click();
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.x).toBe(0);
  await expect(edge).toBeHidden();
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
  // What padbench is over the empty pad, and how to bring a pad onto the screen under it.
  const landing = page.locator('#stage [data-landing]');
  const title = landing.getByRole('heading', { name: 'Test everything in your browser' });
  await expect(title).toBeVisible();
  await expect(landing).toContainText('For PlayStation, Xbox and Nintendo controllers.');
  const prompt = landing.getByText('Connect a controller, then press any button');
  await expect(prompt).toBeVisible();
  const pad = (await empty.boundingBox())!;
  expect(pad.width).toBeGreaterThan(200);
  expect((await title.boundingBox())!.y).toBeLessThan(pad.y);
  expect((await prompt.boundingBox())!.y).toBeGreaterThan(pad.y + pad.height);
  // An outline only, with no labels: no trigger's fill shows where the shoulders overlap it.
  const rises = empty.locator('.rise');
  expect(await rises.count()).toBeGreaterThan(0);
  for (const rise of await rises.all()) await expect(rise).toBeHidden();
  for (const label of await empty.locator('.label').all()) await expect(label).toBeHidden();
  // It plays a demo, marked as one, which its button pauses and plays again, the lamp before the
  // line under it blinking while the demo plays and lit while it is paused.
  const pause = landing.getByRole('button', { name: 'Pause the demo' });
  await expect(pause).toBeVisible();
  await expect(landing.getByText('Demo', { exact: true })).toBeVisible();
  const playing = () =>
    empty.locator('[data-control="south"] .cap').evaluate((el) => el.getAnimations()[0]?.playState);
  const blinking = () => landing.locator('.lamp').evaluate((el) => el.getAnimations().length > 0);
  await expect.poll(playing).toBe('running');
  await expect.poll(blinking).toBe(true);
  await pause.click();
  await expect.poll(playing).toBe('paused');
  await expect.poll(blinking).toBe(false);
  await landing.getByRole('button', { name: 'Play the demo' }).click();
  await expect.poll(playing).toBe('running');
  await expect.poll(blinking).toBe(true);
  // Three rounds of it, after which it rests, the lamp lit and the cards on what it showed them,
  // the tiles it pressed marked and the histogram's bars up, and its button plays the rounds over,
  // as often as it is pressed.
  const rounds = () =>
    empty
      .locator('[data-control="south"] .cap')
      .evaluate((el) => el.getAnimations()[0]?.effect?.getComputedTiming().iterations);
  expect(await rounds()).toBe(3);
  const tile = page.locator('[data-tiles-waiting] .presses i').first();
  const bar = page.locator('[data-tiles-waiting] .bars i').first();
  for (let replay = 0; replay < 2; replay++) {
    await page.evaluate(() => {
      for (const part of document.getAnimations()) {
        if (part.effect?.getComputedTiming().endTime !== Infinity) part.finish();
      }
    });
    await expect.poll(playing).toBe('finished');
    await expect.poll(blinking).toBe(false);
    await expect
      .poll(() => tile.evaluate((el) => getComputedStyle(el).borderTopStyle))
      .toBe('solid');
    await expect.poll(() => bar.evaluate((el) => getComputedStyle(el).scale)).toBe('1');
    await landing.getByRole('button', { name: 'Play the demo' }).click();
    await expect.poll(playing).toBe('running');
    await expect.poll(blinking).toBe(true);
    await expect(pause).toBeVisible();
  }
  // The tiles wait under it, each saying what it will show, with what else is tested under them.
  const waiting = page.locator('[data-tiles-waiting] .tile');
  await expect(waiting).toHaveCount(4);
  await expect(waiting.first()).toContainText('Every press, and any that counts twice.');
  await expect(waiting.first()).not.toContainText('—');
  await expect(page.getByRole('list', { name: 'Also tested' }).getByRole('listitem')).toHaveText([
    'Vibration',
    'Lights',
    'PS5 adaptive triggers',
    'Game tests'
  ]);
  await expect(heading(page)).toHaveCount(0);
  // With no pad there are no details, so neither the panel nor its button shows.
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Details panel' })).toHaveCount(0);
  // It goes as a pad comes, named at the stage's head, and the cards fill in: Buttons and Sticks,
  // since the Gamepad API counts no rate and reads no motion; the details show beside them.
  await connect(page, [DUALSENSE]);
  await expect(empty).toHaveCount(0);
  await expect(landing).toHaveCount(0);
  await expect(page.locator('[data-tiles-waiting]')).toHaveCount(0);
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('#stage [data-tile]')).toHaveCount(2);
  await expect(page.locator('#details')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Details panel' })).toBeVisible();
  // One pad: no All.
  await expect(page.getByRole('button', { name: /^All/ })).toHaveCount(0);
});

test("in a short window or a narrow one, the landing's cards never cover what to do", async ({
  page
}) => {
  await fakeGamepads(page);
  const prompt = page
    .locator('#stage [data-landing]')
    .getByText('Connect a controller, then press any button');
  const cards = page.locator('[data-tiles-waiting]');
  for (const [width, height] of [
    [1280, 500],
    [400, 700]
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(prompt).toBeVisible();
    const [line, under] = await Promise.all([prompt.boundingBox(), cards.boundingBox()]);
    expect(line!.y + line!.height).toBeLessThanOrEqual(under!.y);
    // The stage scrolls to them, never the page.
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
    await cards.scrollIntoViewIfNeeded();
    await expect(cards).toBeInViewport();
  }
  // In the narrow one, two to a row.
  const tiles = cards.locator('.tile');
  const [first, second, third] = await Promise.all(
    [0, 1, 2].map(async (i) => (await tiles.nth(i).boundingBox())!)
  );
  expect(second.y).toBe(first.y);
  expect(third.y).toBeGreaterThanOrEqual(first.y + first.height);
});
