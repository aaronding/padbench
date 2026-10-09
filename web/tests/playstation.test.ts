import { expect, test, type Page } from '@playwright/test';

// The DualSense and the DualShock 4 drawn as themselves, and the PlayStation stage they and every
// pad presenting as one get (docs/plan.md, Controller drawings, The stage and Pad tools): no
// Layout for a pad drawn as itself, Light and Triggers in its tools, never pressed through the
// Gamepad API, which sets neither, and the columns beside the drawing, under it where they do not
// fit, and under it on a phone; and a pad the browser gives no ids, drawn as the only model its
// name could be, its touchpad's click named by its maker as recognising it finds. What Light and Triggers open is in webhid.test.ts.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it, with `buttons`
   * buttons. */
  connect(slot: number, id: string, buttons: number): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1, as a trigger is. */
  pull(index: number, value: number): void;
}

type Fakes = { fakePads: FakePads };

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
/** What a DualShock 4 reports, and every pad presenting its second ids, the Tarantula Pro's PS4
 * mode among them. */
const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
/** A DualSense as Chrome on a Mac lists it, reading it through Apple's Game Controller framework:
 * by its name, with no ids, and with the touchpad's click as button 17. */
const MAC_DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD)';
/** A DualShock 4 as Chrome on a Mac lists it: by the name it reports, too common to say which pad
 * it is, with no ids. */
const MAC_DS4 = 'Wireless Controller (STANDARD GAMEPAD)';

/** Fakes the Gamepad API in the page, with four slots of standard pads, of 17 buttons unless
 * `connect` says otherwise. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    (window as unknown as Fakes).fakePads = {
      connect(slot, id, buttons) {
        const pad = {
          id,
          index: slot,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: buttons }, () => ({
            pressed: false,
            touched: false,
            value: 0
          }))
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

/** Opens the tester, and plugs in a pad of `buttons` buttons once the page reads pads and knows
 * the models. */
async function connect(page: Page, id: string, buttons = 17): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate(
    ([id, buttons]) => (window as unknown as Fakes).fakePads.connect(0, id, buttons),
    [id, buttons] as const
  );
}

const tools = (page: Page) => page.locator('#stage .pad-tools');
const tool = (page: Page, name: string) => tools(page).getByRole('button', { name, exact: true });
const drawing = (page: Page) => page.locator('#stage .pad-drawing');
const meter = (page: Page, trigger: string) => page.locator(`#stage [data-meter="${trigger}"]`);
/** The share of the DualSense drawing's box left empty beside its top third, where its trigger
 * meters stand (sony.ts). */
const MARGIN = 0.08;

test('a DualSense is drawn as itself, with no Layout, and Light and Triggers in its tools', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'dualsense');
  await expect(tool(page, 'Layout')).toHaveCount(0);

  // A meter beside each trigger, in the margin the drawing's box leaves empty beside the pad, from
  // its top down a third of its height, with no label, since it stands by its trigger: L2's on the
  // left.
  const l2 = meter(page, 'left_trigger');
  const r2 = meter(page, 'right_trigger');
  await expect(l2.locator('.label')).toHaveCount(0);
  const [left, pad, right] = await Promise.all(
    [l2, page.locator('#stage .frame'), r2].map(async (part) => (await part.boundingBox())!)
  );
  expect(left.x + left.width).toBeLessThanOrEqual(pad.x + MARGIN * pad.width + 1);
  expect(right.x).toBeGreaterThanOrEqual(pad.x + (1 - MARGIN) * pad.width - 1);
  for (const side of [left, right]) {
    expect(Math.abs(side.y - pad.y)).toBeLessThan(1);
    expect(Math.abs(side.height - pad.height / 3)).toBeLessThan(2);
  }
  // Pulled half way, the meter fills half way, and the trigger on the drawing with it.
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(6, 0.5));
  await expect(l2.locator('.fill')).toHaveCSS('transform', 'matrix(1, 0, 0, 0.5, 0, 0)');
  await expect(l2.locator('.value')).toHaveText('50%');
  await expect(drawing(page).locator('[data-control="left_trigger"] .rise')).toHaveCSS(
    '--value',
    '0.5'
  );

  // Through the Gamepad API, which sets neither, Light and Triggers are not pressed, and no panel
  // shows; the stick circles are in the Sticks card.
  for (const name of ['Light', 'Triggers']) {
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(page.locator('[data-light-panel]')).toHaveCount(0);
  await expect(page.locator('#stage [data-trigger-test], #stage [data-trigger-card]')).toHaveCount(
    0
  );
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  // The Controller tab lists the light and the triggers, which WebHID sets, where the browser has it.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const feature = (name: string) => page.locator(`article.controller [data-feature="${name}"]`);
  const hid = await page.evaluate(() => 'hid' in navigator);
  for (const name of ['light', 'triggers']) {
    if (hid) await expect(feature(name)).toHaveAttribute('data-reach', 'webhid');
    else await expect(feature(name)).toHaveCount(0);
  }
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
  // Its triggers have no motors: no Triggers, and the meters alone.
  await expect(tool(page, 'Triggers')).toHaveCount(0);
  await expect(page.locator('#stage [data-meter]')).toHaveCount(2);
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
  await expect(meter(page, 'right_trigger')).toBeVisible();
});

test('the trigger meters stay beside the drawing on a narrow stage and on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 1300 });
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  const beside = async () => {
    const pad = (await page.locator('#stage .frame').boundingBox())!;
    const [left, right] = await Promise.all(
      ['left_trigger', 'right_trigger'].map(async (id) => (await meter(page, id).boundingBox())!)
    );
    return (
      left.x + left.width <= pad.x + MARGIN * pad.width + 1 &&
      right.x >= pad.x + (1 - MARGIN) * pad.width - 1 &&
      left.x >= 0 &&
      right.x + right.width <= page.viewportSize()!.width
    );
  };
  expect(await beside()).toBe(true);

  // On a phone too, and the screen keeps no page scroll at that width, as it does for every pad.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(beside).toBe(true);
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

test("a DualSense Chrome on a Mac gives no ids lights its touchpad, named by its model's maker", async ({
  page
}) => {
  await fakeGamepads(page);
  await connect(page, MAC_DUALSENSE, 18);
  await expect(drawing(page)).toHaveAttribute('data-skin', 'dualsense');

  // Button 17 is the touchpad's click, in the drawing and in the list of buttons.
  const touchpad = drawing(page).locator('[data-control="touchpad"]');
  await expect(touchpad).not.toHaveClass(/pressed/);
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(17, 1));
  await expect(touchpad).toHaveClass(/pressed/);
  await expect(page.locator('ul.buttons li[data-control="touchpad"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('ul.buttons li[data-control="button17"]')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(17, 0));
  await expect(touchpad).not.toHaveClass(/pressed/);

  // With none of its buttons left only numbered, the Controller tab says the browser leaves Mute
  // out.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await expect(page.locator('article.controller')).toContainText(
    "The browser's Gamepad API cannot report Mute on this controller."
  );
});

test('a DualShock 4 Chrome on a Mac gives no ids presents as one, until answered as none', async ({
  page
}) => {
  await fakeGamepads(page);
  await connect(page, MAC_DS4, 18);
  // Its name, which copies report too, settles no model, but the DualShock 4 is the only one it
  // could be: it is drawn as one, with the PlayStation stage, and its button 17, by Sony's use of
  // it, is the touchpad's click, which lights the drawn touchpad.
  await expect(drawing(page)).toHaveAttribute('data-skin', 'dualshock-4');
  await expect(tool(page, 'Light')).toBeVisible();
  await expect(page.locator('ul.buttons li[data-control="button17"]')).toHaveCount(0);
  const touchpad = drawing(page).locator('[data-control="touchpad"]');
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(17, 1));
  await expect(touchpad).toHaveClass(/pressed/);

  // The Controller tab says what it presents as, and still asks which pad it is.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await expect(page.locator('article.controller [data-presents-as]')).toHaveText(
    'Sony DualShock 4'
  );
  const which = page.locator('[data-question="which-pad"]');
  await expect(which.locator('button[data-model="sony-dualshock-4"]')).toBeVisible();
  // Answered "None of these", it is none of them: drawn as a pad, with Layout.
  await which.locator('button[data-model="none"]').click();
  await expect(drawing(page)).not.toHaveAttribute('data-skin');
  await expect(tool(page, 'Layout')).toBeVisible();
});

test('in Firefox on a Mac, a DualSense says over the stage that it sends nothing by Bluetooth, until Not now', async ({
  page
}) => {
  await page.addInitScript(() => {
    const agent =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:144.0) Gecko/20100101 Firefox/144.0';
    Object.defineProperty(navigator, 'userAgent', { get: () => agent });
  });
  await fakeGamepads(page);
  // Firefox's id, which says nothing of the connection, so the notice names it.
  await connect(page, '54c-ce6-DualSense Wireless Controller');
  const notice = page.locator('[data-notice="issue"]');
  await expect(notice).toContainText(
    'Firefox on a Mac shows a DualSense connected by Bluetooth, but reads nothing from it'
  );
  await expect(notice.getByRole('link', { name: 'Known issues, in Help' })).toHaveAttribute(
    'href',
    '/help/known-issues#sony-dualsense'
  );
  await notice.getByRole('button', { name: 'Not now' }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate(() =>
    (window as unknown as Fakes).fakePads.connect(0, '54c-ce6-DualSense Wireless Controller', 17)
  );
  await expect(page.locator('#stage .pad-drawing')).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('in Firefox, a DualShock 4 says over the stage what Firefox does with it, on Windows and on a Mac', async ({
  page,
  context
}) => {
  /** Opens the tester in Firefox on `system`, with a pad at a DualShock 4's ids, which every pad
   * presenting as one copies, in Firefox's own words. */
  async function inFirefox(on: Page, system: string): Promise<void> {
    await on.addInitScript((system) => {
      const agent = `Mozilla/5.0 (${system}; rv:144.0) Gecko/20100101 Firefox/144.0`;
      Object.defineProperty(navigator, 'userAgent', { get: () => agent });
    }, system);
    await fakeGamepads(on);
    await connect(on, '54c-9cc-Wireless Controller');
  }

  // On Windows, over Bluetooth, which the Gamepad API cannot tell, it sends nothing.
  await inFirefox(page, 'Windows NT 10.0; Win64; x64');
  const notice = page.locator('[data-notice="issue"]');
  await expect(notice).toContainText(
    'Firefox on Windows shows a DualShock 4 connected by Bluetooth, but reads nothing from it'
  );
  await expect(notice.getByRole('link', { name: 'Known issues, in Help' })).toHaveAttribute(
    'href',
    '/help/known-issues#sony-dualshock-4'
  );

  // On a Mac, by USB, it is slow.
  const mac = await context.newPage();
  await inFirefox(mac, 'Macintosh; Intel Mac OS X 10.15');
  await expect(mac.locator('[data-notice="issue"]')).toContainText(
    'In Firefox on a Mac, a DualShock 4 connected by USB responds slowly'
  );
});

test('in Chrome, a DualSense gets no notice of the issue Firefox on a Mac has', async ({
  page
}) => {
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await expect(drawing(page)).toBeVisible();
  await expect(page.locator('[data-notice]')).toHaveCount(0);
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

/** Says the page runs on a phone or tablet: the agent its browser gives, and how many touch points
 * its screen has, which tells an iPad, whose browser says it is a Mac, from one. */
async function onDevice(page: Page, agent: string, touchPoints: number): Promise<void> {
  await page.addInitScript(
    ([agent, touchPoints]) => {
      Object.defineProperty(navigator, 'userAgent', { get: () => agent });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => touchPoints });
    },
    [agent, touchPoints] as const
  );
}

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

test('on a phone or tablet, the pad tools offer no source to choose, and keep the rest', async ({
  page,
  context
}) => {
  const devices = [
    [ANDROID, 5],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      5
    ],
    // An iPad's browser says it is a Mac, which has no touch screen.
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      5
    ]
  ] as const;
  for (const [agent, touchPoints] of devices) {
    const on = await context.newPage();
    await onDevice(on, agent, touchPoints);
    await fakeGamepads(on);
    await connect(on, DUALSENSE);
    await expect(tool(on, 'Light')).toBeVisible();
    await expect(tools(on).getByRole('group', { name: 'Read through' })).toHaveCount(0);
    await on.close();
  }
  // On a computer, the choice stays.
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await expect(tools(page).getByRole('group', { name: 'Read through' })).toBeVisible();
});

test("on Android, a DualSense's Buttons card is marked, and its sign leads to what names its buttons", async ({
  page
}) => {
  await onDevice(page, ANDROID, 5);
  await fakeGamepads(page);
  await connect(page, DUALSENSE);
  await page.locator('[data-tile="buttons"] [data-buttons-flag]').click();
  const issue = page.locator(
    'article.controller [data-buttons-said] [data-issue="dualsense-android-usb-buttons"]'
  );
  await expect(issue).toContainText("doesn't say which of a DualSense's buttons is which");
  await expect(issue).toContainText('Check every control');
});
