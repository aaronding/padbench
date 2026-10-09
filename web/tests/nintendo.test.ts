import { expect, test, type Page } from '@playwright/test';

// The Switch Pro Controller drawn as itself, and Nintendo's stage it and every pad presenting as
// one get (docs/plan.md, Controller drawings, The stage and Pad tools), through the Gamepad API:
// no Layout, ZL and ZR as buttons with no meter, Light and Vibrate in its tools, Light never
// pressed there, which sets no lights, and Vibrate opening the motor test only where the browser
// rumbles the pad, by strengths alone; and a pad Safari names only "Pro Controller", which only
// the Switch Pro Controller could be. What Light and Vibrate open through WebHID is in
// webhid.test.ts.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1. */
  pull(index: number, value: number): void;
}
type Fakes = { fakePads: FakePads };

const PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
/** A Switch Pro Controller as Safari lists it, through Apple's Game Controller framework: by a
 * name its copies report too, with no ids. */
const SAFARI_PRO = 'Pro Controller Extended Gamepad';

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
        // The actuator a test gave the page, where it gave one, as a browser gives a pad it can
        // rumble.
        const actuator = (window as unknown as { actuator?: unknown }).actuator;
        if (actuator) Object.assign(pad, { vibrationActuator: actuator });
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
  // Through the Gamepad API, which sets no lights, and here cannot rumble the pad, Light and
  // Vibrate are not pressed, and no panel's card shows; the stick circles are in the Sticks card.
  for (const name of ['Light', 'Vibrate']) {
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(page.locator('[data-light-panel], [data-motor-test]')).toHaveCount(0);
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  // The Controller tab lists the lights WebHID can set, where the browser has it; the stage times
  // ZL's press as a button's, and the Raw tab reads it as no axis.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const tab = page.locator('article.controller');
  if (await page.evaluate(() => 'hid' in navigator)) {
    await expect(tab.locator('[data-feature="light"]')).toHaveText(
      'Player lights and Home ring, through WebHID'
    );
  } else {
    await expect(tab.locator('[data-feature]')).toHaveCount(0);
  }
  await page.evaluate(() => (window as unknown as Fakes).fakePads.pull(6, 0));
  await expect(page.locator('#stage [data-press-times="left_trigger"] .time')).toHaveText(/ ms$/);
  await page.getByRole('tab', { name: 'Raw', exact: true }).click();
  await expect(tab.locator('[data-axis="left_trigger"]')).toHaveCount(0);
});

test("where the browser rumbles it, Nintendo's motor test plays each actuator's strength through it", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await page.addInitScript(() => {
    // An actuator that plays the dual rumble as Chrome gives a Switch Pro Controller, recording
    // each effect and each reset: an effect completes once its time is up, unless a newer one or
    // a reset cuts it short.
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
  await connect(page, PRO);
  const played = () => page.evaluate(() => (window as unknown as { played: unknown[] }).played);
  // Vibrate opens the motor test through the Gamepad API, with no switch to WebHID: a row for
  // each actuator, by strength alone, the card saying what Chrome plays of each.
  await tool(page, 'Vibrate').click();
  await expect(tool(page, 'Vibrate')).toHaveAttribute('aria-pressed', 'true');
  const card = page.locator('[data-motor-test]');
  const left = card.locator('[data-motor-row="left"]');
  const right = card.locator('[data-motor-row="right"]');
  await expect(card.locator('[data-frequency]')).toHaveCount(0);
  await expect(card.locator('[data-browser-motor]')).toContainText('141 Hz');
  await expect(card.locator('[data-browser-motor]')).toContainText('182 Hz');
  // The left plays as the strong motor, the right as the weak one, each alone.
  const rumble = { duration: 1000, startDelay: 0 };
  await left.locator('[data-play]').click();
  await expect
    .poll(async () => (await played())[0])
    .toEqual(['dual-rumble', { ...rumble, strongMagnitude: 0.5, weakMagnitude: 0 }]);
  await right.locator('[data-play]').click();
  await expect
    .poll(async () => (await played()).at(-1))
    .toEqual(['dual-rumble', { ...rumble, strongMagnitude: 0, weakMagnitude: 0.5 }]);
  await expect(left.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await right.locator('[data-play]').click();
  await expect.poll(async () => (await played()).at(-1)).toEqual(['reset']);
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

test("a pad Safari names only Pro Controller presents as a Switch Pro Controller, with Nintendo's stage", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeGamepads(page);
  await connect(page, SAFARI_PRO);
  // The only model its name could be: drawn as one, in Nintendo's labels, with Nintendo's stage,
  // while the Controller tab says what it presents as and still asks which pad it is.
  await expect(drawing(page)).toHaveAttribute('data-skin', 'switch-pro');
  await expect(tool(page, 'Layout')).toHaveCount(0);
  await expect(tool(page, 'Vibrate')).toBeVisible();
  await expect(
    page.locator('#stage ul.buttons li[data-seen="false"] .control-label').first()
  ).toHaveText('B');
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  await expect(page.locator('article.controller [data-presents-as]')).toHaveText(
    'Nintendo Switch Pro Controller'
  );
  await expect(
    page.locator('[data-question="which-pad"] button[data-model="nintendo-switch-pro-controller"]')
  ).toBeVisible();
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

/** Says the page runs in the browser `agent` names, before it loads. */
async function inBrowser(page: Page, agent: string): Promise<void> {
  await page.addInitScript((agent) => {
    Object.defineProperty(navigator, 'userAgent', { get: () => agent });
  }, agent);
}

const FIREFOX_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0';
const FIREFOX_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:144.0) Gecko/20100101 Firefox/144.0';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
/** A Switch Pro Controller as Firefox names it, by its ids and the name it reports. */
const FIREFOX_PRO = '57e-2009-Pro Controller';

test("in Firefox on Windows, a Switch Pro Controller's cards and Controller tab say what Firefox misses", async ({
  page,
  context
}) => {
  await inBrowser(page, FIREFOX_WINDOWS);
  await fakeGamepads(page);
  await connect(page, FIREFOX_PRO);
  // Its Home and Capture, which Firefox never passes on over Bluetooth, and the Gamepad API cannot
  // tell which connection it is on: a sign on the Buttons card, and the words in the Controller
  // tab, where what it says of the pad's buttons is.
  await expect(page.locator('[data-tile="buttons"] [data-buttons-flag]')).toBeVisible();
  await expect(
    page.locator(
      'article.controller [data-buttons-said] [data-issue="switch-pro-firefox-windows-bluetooth-buttons"]'
    )
  ).toContainText("no press of a Switch Pro Controller's Home or Capture button");
  // Its sticks' edge, which each browser scales its own way.
  await expect(
    page.locator('[data-tile="sticks"] [data-issue="switch-pro-windows-usb-stick-edge"]')
  ).toContainText('each browser scales them its own way');
  // And why Vibrate is not offered, under what padbench can play or set on it.
  const vibrate = page.locator(
    'article.controller [data-issue="switch-pro-firefox-windows-vibrate"]'
  );
  await expect(vibrate).toContainText("Firefox can't make a Switch Pro Controller vibrate");
  await expect(vibrate.getByRole('link', { name: 'Known issues, in Help' })).toHaveAttribute(
    'href',
    '/help/known-issues#nintendo-switch-pro-controller'
  );

  // In Chrome, only the sticks' edge.
  const chrome = await context.newPage();
  await fakeGamepads(chrome);
  await connect(chrome, PRO);
  await expect(chrome.locator('[data-tile="sticks"] [data-issue]')).toHaveCount(1);
  await expect(chrome.locator('article.controller [data-buttons-said] [data-issue]')).toHaveCount(
    0
  );
  await expect(chrome.locator('article.controller [data-issue]')).toHaveCount(0);
});

test('in Firefox on a Mac, a Switch Pro Controller says over the stage that Firefox misreads it', async ({
  page
}) => {
  await inBrowser(page, FIREFOX_MAC);
  await fakeGamepads(page);
  await connect(page, FIREFOX_PRO);
  await expect(page.locator('[data-notice="issue"]')).toContainText(
    'Firefox on a Mac misreads a Switch Pro Controller connected by USB'
  );
});

test("in Safari on a Mac, a Switch Pro Controller's Buttons card marks the Capture Safari leaves out", async ({
  page
}) => {
  await inBrowser(page, SAFARI_MAC);
  await fakeGamepads(page);
  await connect(page, SAFARI_PRO);
  // Its 18th button, past the 17 Safari passes on, by USB and Bluetooth alike.
  const flag = page.locator('[data-tile="buttons"] [data-buttons-flag]');
  await expect(flag).toHaveAttribute('aria-label', /^Capture not shown here/);
  await flag.click();
  await expect(page.locator('article.controller [data-buttons-said]')).toContainText(
    'so it cannot report Capture on this controller'
  );
});
