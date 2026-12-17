import { expect, test, type Page } from '@playwright/test';

// The Gamepad API as each browser engine gives it, faked with addInitScript: Chrome's and
// Firefox's pads, whose buttons have `touched` and whose timestamps are milliseconds of page time,
// and Safari's, whose buttons do not and whose timestamps are seconds from the system's start.
// Every browser shows a pad only once the page has seen input from it, so a pad appears with what
// revealed it already held.

type Engine = 'chrome' | 'firefox' | 'safari';

interface FakeBrowser {
  /** Puts the pad in slot 0 with these buttons held, and says it connected. */
  reveal(held: number[]): void;
  /** Presses or lets go of a button, stamped `ago` ms before now. */
  press(index: number, down: boolean, ago?: number): void;
  /** Moves an axis, stamped now. */
  tilt(axis: number, value: number): void;
  /** Stamps the pad with a time `ms` of page time, in the engine's own unit and origin. */
  stampAt(ms: number): void;
  /** Page time of the latest stamp, in ms. */
  stampedAt: number;
}

async function fakeBrowser(
  page: Page,
  engine: Engine,
  id: string,
  { rumbles = false, mapping = 'standard', buttons = 17, axes = 4, rest = [] as number[] } = {}
): Promise<void> {
  await page.addInitScript(
    ({ engine, id, rumbles, mapping, buttons, axes, rest }) => {
      // Safari counts from the system's start, which here was 500 s before the page's.
      const stamp = (ms: number) => (engine === 'safari' ? (ms + 500_000) / 1000 : ms);
      const button = () =>
        engine === 'safari'
          ? { pressed: false, value: 0 }
          : { pressed: false, touched: false, value: 0 };
      const pad = {
        id,
        index: 0,
        connected: true,
        mapping,
        timestamp: 0,
        // Each axis where it rests: as `rest` gives, or 0.
        axes: Array.from({ length: axes }, (_, i) => rest[i] ?? 0),
        buttons: Array.from({ length: buttons }, button)
      };
      // An actuator that plays every rumble, and counts them.
      const played = { count: 0 };
      if (rumbles) {
        Object.assign(pad, {
          vibrationActuator: {
            effects: ['dual-rumble'],
            playEffect: async () => {
              played.count++;
              return 'complete';
            }
          }
        });
      }
      (window as unknown as { played: typeof played }).played = played;
      const slots: (typeof pad | null)[] = [];
      Object.defineProperty(Navigator.prototype, 'getGamepads', {
        configurable: true,
        // A new array each call, as every browser gives.
        value: () => [...slots]
      });
      const fake: FakeBrowser = {
        stampedAt: 0,
        stampAt(ms) {
          pad.timestamp = stamp(ms);
          fake.stampedAt = ms;
        },
        reveal(held) {
          for (const i of held) pad.buttons[i] = { ...button(), pressed: true, value: 1 };
          fake.stampAt(performance.now());
          slots[0] = pad;
          const event = new Event('gamepadconnected');
          Object.defineProperty(event, 'gamepad', { value: pad });
          window.dispatchEvent(event);
        },
        press(index, down, ago = 0) {
          pad.buttons[index] = { ...button(), pressed: down, value: down ? 1 : 0 };
          fake.stampAt(performance.now() - ago);
        },
        tilt(axis, value) {
          pad.axes[axis] = value;
          fake.stampAt(performance.now());
        }
      };
      (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser = fake;
    },
    { engine, id, rumbles, mapping, buttons, axes, rest }
  );
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
}

/** Waits for two frames, so the page has read whatever the fake changed before. */
function frames(page: Page) {
  return page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}

function fake(page: Page) {
  return {
    reveal: (held: number[]) =>
      page.evaluate(
        (held) => (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser.reveal(held),
        held
      ),
    press: (index: number, down: boolean, ago = 0) =>
      page.evaluate(
        ([index, down, ago]) =>
          (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser.press(index, down, ago),
        [index, down, ago] as [number, boolean, number]
      ),
    tilt: (axis: number, value: number) =>
      page.evaluate(
        ([axis, value]) =>
          (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser.tilt(axis, value),
        [axis, value]
      ),
    stampedAt: () =>
      page.evaluate(() => (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser.stampedAt)
  };
}

test('the press that reveals a pad is seen like any other', async ({ page }) => {
  await fakeBrowser(
    page,
    'chrome',
    'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
  );
  const pad = fake(page);
  await pad.reveal([0]);
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const south = page.locator('#stage ul.buttons li[data-control="south"]');
  await expect(south).toHaveAttribute('data-pressed', 'true');
  await expect(south).toHaveAttribute('data-seen', 'true');
  await pad.press(0, false);
  await expect(south).toHaveAttribute('data-pressed', 'false');
  await expect(south).toHaveAttribute('data-seen', 'true');
  await expect(page.locator('#stage ul.buttons li[data-seen="true"]')).toHaveCount(1);
});

test.describe('in Safari', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
  });

  test("Safari's pad is named without its profile, and timed by its timestamps", async ({
    page
  }) => {
    await fakeBrowser(page, 'safari', 'DualSense Wireless Controller Extended Gamepad');
    const pad = fake(page);
    await pad.reveal([]);
    await pad.tilt(0, 0.2);
    // The whole name, with nothing of the profile left after it.
    await expect(page.locator('article.controller h2')).toHaveText('DualSense Wireless Controller');

    // A few stamps far enough apart tell the unit, seconds, and the offset.
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(60);
      await pad.tilt(0, 0.2 + i / 100);
    }
    // A press, and its release stamped 12.3 ms after it, though the page reads it 200 ms later.
    await pad.press(0, true);
    const pressed = await pad.stampedAt();
    await page.waitForTimeout(200);
    await page.evaluate((at) => {
      const fake = (window as unknown as { fakeBrowser: FakeBrowser }).fakeBrowser;
      const pad = navigator.getGamepads()[0]!;
      (pad.buttons as unknown as { pressed: boolean; value: number }[])[0] = {
        pressed: false,
        value: 0
      };
      fake.stampAt(at + 12.3);
    }, pressed);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    await expect(page.locator('#stage [data-press-times="south"] .time')).toHaveText('12 ms');
  });

  test("a Switch Pro Controller's A, B, X and Y light where they sit, which Safari hands on by label", async ({
    page
  }) => {
    await fakeBrowser(page, 'safari', 'Pro Controller Extended Gamepad');
    const pad = fake(page);
    await pad.reveal([]);
    const tile = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    // Safari's first button is the one labelled A, which sits east; its second, B, south; its
    // third, X, north; and its fourth, Y, west.
    for (const [index, control] of [
      [0, 'east'],
      [1, 'south'],
      [2, 'north'],
      [3, 'west']
    ] as const) {
      await pad.press(index, true);
      await expect(tile(control)).toHaveAttribute('data-pressed', 'true');
      await expect(page.locator('#stage ul.buttons li[data-pressed="true"]')).toHaveCount(1);
      await pad.press(index, false);
      await expect(tile(control)).toHaveAttribute('data-pressed', 'false');
    }
    await expect(tile('east')).toContainText('A');
  });

  test('a pad Safari gives no standard layout keeps its numbers, and a notice says where it is named', async ({
    page
  }) => {
    // Safari numbers a pad it gives no standard layout in an order of its own, which no map is
    // for, so its buttons stay as Safari numbers them.
    await fakeBrowser(page, 'safari', 'USB Gamepad', { mapping: '', buttons: 12 });
    await fake(page).reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    await expect(page.locator('#stage ul.buttons li[data-control="button0"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    const notice = page.locator('[data-notice="unnamed"]');
    await expect(notice).toContainText(
      "This browser does not say which of this controller's buttons is which, so they are numbered as it reports them. Chrome or Edge on Windows or a Mac does."
    );
    await expect(
      notice.getByRole('button', { name: 'Name them by checking every control' })
    ).toBeEnabled();
  });

  test('a notice says how long Safari passed on nothing while its window was not in front', async ({
    page
  }) => {
    await fakeBrowser(page, 'safari', 'DualSense Wireless Controller Extended Gamepad');
    const pad = fake(page);
    await pad.reveal([0]);
    await expect(
      page.getByRole('heading', { name: 'DualSense Wireless Controller' })
    ).toBeVisible();
    const focus = (focused: boolean) =>
      page.evaluate((focused) => {
        document.hasFocus = () => focused;
        window.dispatchEvent(new Event(focused ? 'focus' : 'blur'));
      }, focused);

    // Another window in front for over a second: said once it is back in front.
    await focus(false);
    await page.waitForTimeout(1_200);
    await focus(true);
    const notice = page.locator('[data-notice="hidden"]');
    await expect(notice).toContainText(
      'While this window was not in front, the browser passed on no controller input for 1 second'
    );
  });
});

test.describe('in Chrome on Windows', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
  });

  test('a pad Chrome gives no standard layout is named by the map its record gives', async ({
    page
  }) => {
    // A Switch 2 Pro Controller, which Chrome numbers by its descriptor, as padbench does a HID
    // pad, so its record's map names it: its 21 buttons, and its sticks on axes 0, 1, 3 and 5.
    await fakeBrowser(page, 'chrome', 'If_Hid (Vendor: 057e Product: 2069)', {
      mapping: '',
      buttons: 21,
      axes: 6
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('south')).toHaveAttribute('data-pressed', 'true');
    // Its C, button 21, which SDL_GameControllerDB's mapping leaves out.
    await pad.press(20, true);
    await expect(button('misc2')).toHaveAttribute('data-pressed', 'true');
    await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
  });

  test("a fight stick its record maps is drawn with its touchpad's button, which lights", async ({
    page
  }) => {
    // HORI's Fighting Stick α in its PS4 mode, as Chrome numbers it: fourteen buttons, the sticks
    // on X, Y, Z and Rz, L2 and R2 on Rx and Ry, resting at -1, and the lever, set to the d-pad, on
    // the hat, axis 9.
    await fakeBrowser(page, 'chrome', 'HORI FIGHTING STICK α (Vendor: 0f0d Product: 01fa)', {
      mapping: '',
      buttons: 14,
      axes: 10,
      rest: [0.0039, 0.0039, 0.0039, -1, -1, 0.0039, 0, 0, 0, 23 / 7]
    });
    const pad = fake(page);
    await pad.reveal([1]);
    await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
    const touchpad = page.locator('.stage .live-pad [data-control="touchpad"]');
    await expect(touchpad).toHaveCount(1);
    await pad.press(13, true);
    await expect(touchpad).toHaveClass(/pressed/);

    // Its touchpad's button, and the rest its record's map names, in the Buttons card; L2 and
    // R2's buttons, which repeat their axes, are left out, so nothing stays numbered.
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('touchpad')).toHaveAttribute('data-pressed', 'true');
    await expect(button('south')).toHaveAttribute('data-seen', 'true');
    await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  });

  test("a half of a PS VR2 Sense pair is named by its record's map, and shows only its own controls", async ({
    page
  }) => {
    // The right one, as Chrome on Windows lists it: twenty buttons, the pair's, and six axes, its
    // stick on 0 and 1 and its trigger on 2, resting at -1, as do the others.
    await fakeBrowser(
      page,
      'chrome',
      'PlayStation VR2 Sense Controller (R) (Vendor: 054c Product: 0e46)',
      {
        mapping: '',
        buttons: 20,
        axes: 6,
        rest: [0.0039, 0.0039, -1, -1, -1, -1]
      }
    );
    const pad = fake(page);
    await pad.reveal([1]);
    await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'pad');
    await expect(page.locator('.stage .live-pad [data-control="south"]')).toHaveClass(/pressed/);
    // Options, and the trigger's click, which repeats the trigger and so names nothing.
    await pad.press(9, true);
    await pad.press(7, true);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    await expect(page.locator('#stage ul.buttons li[data-control="start"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    // Its own controls named, none of the left half's, and the trigger's click left out; a finger
    // resting on its stick presses a numbered button, its touch sensor's.
    await expect(page.locator('#stage ul.buttons li:not([data-control^="button"])')).toHaveCount(7);
    await expect(page.locator('#stage ul.buttons li[data-control="west"]')).toHaveCount(0);
    await expect(page.locator('#stage ul.buttons li[data-control="button7"]')).toHaveCount(0);
    await pad.press(18, true);
    await expect(page.locator('#stage ul.buttons li[data-control="button18"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  });

  test('a DualShock 3, which sends nothing, has a notice say it is not supported, and why', async ({
    page
  }) => {
    // As Chrome on Windows lists a genuine one: by its name and ids, with 19 buttons and 6 axes
    // under no standard layout, none of which ever changes.
    await fakeBrowser(page, 'chrome', 'PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)', {
      mapping: '',
      buttons: 19,
      axes: 6
    });
    const pad = fake(page);
    await pad.reveal([]);
    await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
    const notice = page.locator('[data-notice="unread"]');
    await expect(notice).toContainText(
      'PadBench does not support the DualShock 3. It sends nothing until it is asked to, which PadBench does not do, so nothing pressed on it shows here.'
    );
    // It is the pad's only notice: nothing can be pressed to guess its buttons.
    await expect(notice.getByRole('button')).toHaveCount(1);
    await expect(notice.locator('.more')).toHaveCount(0);
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);

    // A pad at its name and ids that does report, as a copy may, is read like any other, and the
    // notice goes.
    await pad.press(0, true);
    await expect(notice).toHaveCount(0);
  });

  test('a headset Chrome lists as a gamepad gets no tab, and a notice says it does not appear to be a controller', async ({
    page
  }) => {
    // As Chrome on Windows lists one, for its volume and mute keys: seven buttons and no axes
    // under no standard layout.
    await fakeBrowser(page, 'chrome', 'HyperX Cloud III Wireless (Vendor: 03f0 Product: 05b7)', {
      mapping: '',
      buttons: 7,
      axes: 0
    });
    const headset = fake(page);
    await headset.reveal([]);
    const notice = page.locator('[data-notice="other"]');
    await expect(notice).toHaveText(
      "HyperX Cloud III Wireless doesn't appear to be a controller, so PadBench doesn't show it."
    );
    // A key of its pressed shows nothing: the page still waits for a controller.
    await headset.press(0, true);
    await frames(page);
    await expect(page.locator('article.controller')).toHaveCount(0);

    // "Not now" hides it from then on.
    await notice.getByRole('button', { name: 'Not now' }).click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await fake(page).reveal([]);
    await frames(page);
    await expect(page.locator('[data-notice]')).toHaveCount(0);
  });

  test('a headset beside a controller has no notice, which shows only while no controller does', async ({
    page
  }) => {
    // A headset as Chrome on Windows lists it, in the first slot, and a DualSense in the second,
    // once `reveal()` connects it, until `unplug()` takes it away.
    await page.addInitScript(() => {
      const button = () => ({ pressed: false, touched: false, value: 0 });
      const headset = {
        id: 'HyperX Cloud III Wireless (Vendor: 03f0 Product: 05b7)',
        index: 0,
        connected: true,
        mapping: '',
        timestamp: 1,
        axes: [],
        buttons: Array.from({ length: 7 }, button)
      };
      const pad = {
        id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
        index: 1,
        connected: true,
        mapping: 'standard',
        timestamp: 1,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, button)
      };
      let shown = false;
      Object.defineProperty(Navigator.prototype, 'getGamepads', {
        configurable: true,
        value: () => [headset, shown ? pad : null]
      });
      const tell = (type: string) => {
        const event = new Event(type);
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      };
      Object.assign(window, {
        reveal() {
          shown = true;
          tell('gamepadconnected');
        },
        unplug() {
          shown = false;
          tell('gamepaddisconnected');
        }
      });
    });
    await page.goto('/');
    const notice = page.locator('[data-notice="other"]');
    await expect(notice).toBeVisible();

    await page.evaluate(() => (window as unknown as { reveal(): void }).reveal());
    await expect(page.locator('article.controller')).toHaveCount(1);
    await expect(notice).toHaveCount(0);

    // The controller gone, the headset is all there is again, and the notice is back.
    await page.evaluate(() => (window as unknown as { unplug(): void }).unplug());
    await expect(page.locator('article.controller')).toHaveCount(0);
    await expect(notice).toBeVisible();
  });

  test('a pad nothing names keeps its buttons numbered, and its notice offers the presses that guess them', async ({
    page
  }) => {
    // Ids no record, list or SDL_GameControllerDB knows: Chrome numbers its buttons as padbench
    // numbers a HID pad's, so no other browser would name it either, but four presses guess them.
    await fakeBrowser(page, 'chrome', 'USB Gamepad (Vendor: abcd Product: 1234)', {
      mapping: '',
      buttons: 12
    });
    await fake(page).reveal([0]);
    const notice = page.locator('[data-notice="unnamed"]');
    await expect(notice).toContainText(
      "PadBench doesn't know which of this controller's buttons is which yet, so they are numbered as it reports them."
    );
    await expect(notice).not.toContainText('Chrome or Edge');
    await notice.getByRole('button', { name: 'Guess them from four presses' }).click();
    await expect(page.getByRole('dialog', { name: 'Guess its buttons' })).toContainText(
      'Press the four the drawing rings'
    );
  });

  test("a pad's hat, which Chrome gives as one axis, is its d-pad, and a trigger resting at -1 reads from 0", async ({
    page
  }) => {
    // A generic pad with ids nothing knows, as Chrome numbers it: its sticks on X, Y and Rz,
    // resting a hair off centre, a trigger on Z resting at -1, the axes between that it lacks, and
    // its hat on 9, resting past 1.
    await fakeBrowser(page, 'chrome', 'USB Gamepad (Vendor: abcd Product: 1234)', {
      mapping: '',
      buttons: 12,
      axes: 10,
      rest: [0.0039, 0.0039, -1, 0, 0, 0.0039, 0, 0, 0, 23 / 7]
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    // Right and down, at the hat's fourth position from up.
    await pad.tilt(9, Math.fround(-1 + 6 / 7));
    await expect(button('dpad_right')).toHaveAttribute('data-pressed', 'true');
    await expect(button('dpad_down')).toHaveAttribute('data-pressed', 'true');
    await expect(button('dpad_up')).toHaveAttribute('data-pressed', 'false');
    await pad.tilt(9, 23 / 7);
    await expect(button('dpad_right')).toHaveAttribute('data-pressed', 'false');

    // In the Raw tab, the hat is the d-pad's, not an axis, and X and Y are the left stick, as the
    // guess takes them; each other axis waits on one line until it moves, the trigger until it is
    // pulled, and then reads from 0 at rest.
    await page.getByRole('tab', { name: 'Raw', exact: true }).click();
    await expect(page.locator('[data-raw-buttons] [data-control="dpad_up"] [data-raw]')).toHaveText(
      'A9'
    );
    await expect(page.locator('[data-raw-axes] [data-control="axis9"]')).toHaveCount(0);
    const still = page.locator('[data-still-axes]');
    await expect(still).toHaveText('Not moved yet: A2, A3, A4, A5, A6, A7, A8');
    await expect(page.locator('[data-raw-axes] [data-control="leftx"] [data-raw]')).toHaveText(
      'A0'
    );
    await pad.tilt(5, 0.5);
    await expect(page.locator('[data-axis="axis5"] .value')).toHaveText('50% (0.5)');
    await pad.tilt(2, 1);
    await expect(still).toHaveText('Not moved yet: A3, A4, A6, A7, A8');
    await pad.tilt(2, -1);
    await expect(page.locator('[data-axis="axis2"] .value')).toHaveText('0% (-1)');
  });

  test('a pad SDL_GameControllerDB maps is named by its mapping, and its right stick by the axes it rests on', async ({
    page
  }) => {
    // A GameSir X5 Lite, as Chrome on a Mac reads it: its sixteen buttons numbered as DirectInput
    // numbers them; its sticks on X, Y, Z and Rz, resting a hair off centre, the Rx and Ry it lacks
    // at exactly 0, as Chrome lists them; and its hat on 9. Its mapping puts its right stick on
    // DirectInput's fourth and fifth axes, which Chrome's numbering does not say.
    await fakeBrowser(page, 'chrome', 'GameSir-X5 Lite (Vendor: 3537 Product: 1116)', {
      mapping: '',
      buttons: 16,
      axes: 10,
      rest: [0.0039, 0.0039, 0.0039, 0, 0, 0.0039, 0, 0, 0, 23 / 7]
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('south')).toHaveAttribute('data-pressed', 'true');
    await pad.press(0, false);
    // Its right stick is the two axes after X and Y that rest in their middle, Z and Rz.
    const right = page.locator('.stage .live-pad [data-stick="right"]');
    await pad.tilt(2, 1);
    await expect(right).toHaveClass(/moved/);
    await pad.tilt(2, 0.0039);
    await pad.tilt(5, -1);
    await expect(right).toHaveClass(/moved/);
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  });

  test('a standard pad with a button past the standard layout has no such notice', async ({
    page
  }) => {
    // Its 18th button stays numbered, as no map names it, but its others are named.
    await fakeBrowser(page, 'chrome', 'USB Gamepad (STANDARD GAMEPAD Vendor: abcd Product: 1234)', {
      buttons: 18
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await pad.press(17, true);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    await expect(page.locator('#stage ul.buttons li[data-control="button17"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  });

  test('the motor test warns once that a DualShock 4 on Bluetooth would be switched', async ({
    page
  }) => {
    await fakeBrowser(
      page,
      'chrome',
      'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)',
      { rumbles: true }
    );
    await fake(page).reveal([]);
    const played = () =>
      page.evaluate(() => (window as unknown as { played: { count: number } }).played.count);
    // On the PlayStation stage Vibrate opens the motor test, through the browser, which rumbles
    // the pad; nothing plays until the player asks.
    const vibrate = page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' });
    await vibrate.click();
    await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
    const left = page.locator('[data-motor-test] [data-motor-row="left"] [data-play]');
    const right = page.locator('[data-motor-test] [data-motor-row="right"] [data-play]');
    await left.click();
    const warning = page.getByRole('dialog', { name: /to its full report\?$/ });
    await expect(warning).toContainText('cannot tell whether it is on Bluetooth or USB');
    // The browser's own reading is padbench's here, and Chrome keeps it.
    await expect(warning).not.toContainText("browser's own reading");
    expect(await played()).toBe(0);
    await warning.getByRole('button', { name: 'Switch and vibrate' }).click();
    await expect(warning).toBeHidden();
    await expect(left).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(played).toBeGreaterThan(0);
    await expect(page.locator('#stage').getByText('The pad did not take the rumble.')).toHaveCount(
      0
    );
    // Rumbled once, it is switched if it was on Bluetooth: the right motor plays straight away,
    // and the left rests.
    await right.click();
    await expect(right).toHaveAttribute('aria-pressed', 'true');
    await expect(left).toHaveAttribute('aria-pressed', 'false');
    await expect(warning).toBeHidden();
  });
});

test.describe('in Chrome on Android', () => {
  // A phone, held upright, whose details are in the menu at the top bar's end.
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
    viewport: { width: 412, height: 915 }
  });

  test('a pad Chrome gives no standard layout is read in the standard order it puts it in', async ({
    page
  }) => {
    // A GameSir X5 Lite, which Chromium on Android does not know: it puts its 17 buttons and its
    // sticks in the standard order all the same, but says the layout is not standard, and gives
    // no ids, only the pad's name.
    await fakeBrowser(page, 'chrome', 'GameSir-X5 Lite', { mapping: '' });
    const pad = fake(page);
    await pad.reveal([0]);
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('south')).toHaveAttribute('data-pressed', 'true');
    await pad.press(16, true);
    await expect(button('guide')).toHaveAttribute('data-pressed', 'true');
    await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
    // Its sticks are named, so it has the Sticks card.
    await pad.tilt(2, 0.5);
    await expect(page.locator('#stage [data-tile="sticks"] [data-reading="right"]')).toBeVisible();
    // Its triggers are buttons 6 and 7, and its sticks axes 0 to 3.
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('tab', { name: 'Raw', exact: true }).click();
    const raw = (control: string) =>
      page.locator(`[data-raw-axes] [data-control="${control}"] [data-raw]`);
    await expect(raw('left_trigger')).toHaveText('B6');
    await expect(raw('right_trigger')).toHaveText('B7');
    await expect(raw('rightx')).toHaveText('A2');
  });
});

test.describe('in Chrome on Linux', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
  });

  test("a pad's hat, which the kernel gives as two axes, is its d-pad once each has gone out and back", async ({
    page
  }) => {
    // A generic pad as the kernel gives it: its sticks on 0 to 3, its hat on 4, across, and 5,
    // down.
    await fakeBrowser(page, 'chrome', 'USB Gamepad (Vendor: abcd Product: 1234)', {
      mapping: '',
      buttons: 12,
      axes: 6
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('dpad_up')).toHaveCount(0);
    // Right, then up, each let go: the two are the hat's.
    for (const [axis, value] of [
      [4, 1],
      [4, 0],
      [5, -1],
      [5, 0]
    ]) {
      await pad.tilt(axis, value);
      await frames(page);
    }
    await expect(button('dpad_up')).toHaveAttribute('data-pressed', 'false');
    await pad.tilt(5, -1);
    await expect(button('dpad_up')).toHaveAttribute('data-pressed', 'true');
    await page.getByRole('tab', { name: 'Raw', exact: true }).click();
    await expect(page.locator('[data-raw-axes] [data-control^="axis"]')).toHaveCount(4);
  });

  test("a board whose record gives it a touchpad's button draws it before anything names it, and the check names it", async ({
    page
  }) => {
    // HORI's Fighting Stick α in its PS4 mode, which Chrome on Linux numbers otherwise than its
    // record's map, so its buttons stay numbered; its record says it has a touchpad's button.
    await fakeBrowser(
      page,
      'chrome',
      'HORI CO.,LTD. HORI FIGHTING STICK α (Vendor: 0f0d Product: 01fa)',
      { mapping: '', buttons: 14, axes: 8, rest: [0, 0, 0, -1, -1, 0, 0, 0] }
    );
    const pad = fake(page);
    await pad.reveal([1]);
    await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
    const touchpad = page.locator('.stage .live-pad [data-control="touchpad"]');
    await expect(touchpad).toHaveCount(1);
    await pad.press(13, true);
    await expect(page.locator('#stage ul.buttons li[data-control="button13"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await expect(touchpad).not.toHaveClass(/pressed/);
    await pad.press(13, false);

    // The check of every control asks for it among what the drawing shows and nothing names, and
    // its map names it once the check ends.
    await page
      .locator('[data-notice="unnamed"]')
      .getByRole('button', { name: 'Name them by checking every control' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Check every control' });
    await dialog.getByRole('button', { name: 'Start' }).click();
    const asked = dialog.locator('[data-asked]');
    let step: string | null = null;
    while (step !== 'touchpad') {
      if (step) {
        await dialog.getByRole('button', { name: 'Skip' }).click();
        await expect(asked.or(dialog.locator('[data-check-over]'))).not.toHaveAttribute(
          'data-asked',
          step
        );
      }
      expect(await asked.count()).toBe(1);
      step = await asked.getAttribute('data-asked');
    }
    // The last step it asks for, so the check ends with it.
    await pad.press(13, true);
    await expect(dialog.locator('[data-check-named]')).toHaveText(
      "This browser now names this controller's controls from the map."
    );
    await pad.press(13, false);
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('#stage ul.buttons li[data-control="touchpad"]')).toHaveCount(1);
    await pad.press(13, true);
    await expect(touchpad).toHaveClass(/pressed/);
  });
});

test.describe('in Firefox on the Mac', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0'
  });

  test("a pad Firefox gives no standard layout is named by its record's map for Firefox's order", async ({
    page
  }) => {
    // A Switch 2 Pro Controller, whose 21 buttons Firefox numbers as Chrome does, and its sticks'
    // axes in turn, 0 to 3, where Chrome numbers them by their usage, 0, 1, 3 and 5.
    await fakeBrowser(page, 'firefox', '57e-2069-Switch 2 Pro Controller', {
      mapping: '',
      buttons: 21,
      axes: 4
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('south')).toHaveAttribute('data-pressed', 'true');
    await pad.press(20, true);
    await expect(button('misc2')).toHaveAttribute('data-pressed', 'true');
    await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
    // Each stick's axes where Firefox puts them.
    await page.getByRole('tab', { name: 'Raw', exact: true }).click();
    const raw = (control: string) =>
      page.locator(`[data-raw-axes] [data-control="${control}"] [data-raw]`);
    await expect(raw('leftx')).toHaveText('A0');
    await expect(raw('lefty')).toHaveText('A1');
    await expect(raw('rightx')).toHaveText('A2');
    await expect(raw('righty')).toHaveText('A3');
    // Firefox scales each stick over its whole 12 bits, which a full push covers about 70% of
    // either way, so the record's range for the sticks, 0.15 to 0.85 of each axis, is what reads
    // as full: a push to 0.84 reads past it, as a stick read with the pad's own calibration does.
    await pad.tilt(2, 0.84);
    await expect(page.locator('[data-axis="rightx"] .value')).toHaveText('120% (0.84)');
  });

  test("its sticks' figures, read through the range its record assumes, are estimates", async ({
    page
  }) => {
    await fakeBrowser(page, 'firefox', '57e-2069-Switch 2 Pro Controller', {
      mapping: '',
      buttons: 21,
      axes: 4
    });
    const pad = fake(page);
    await pad.reveal([0]);
    // No browser reads the pad's own calibration, so its sticks' figures are marked as estimates,
    // and the note under them says where it is read: the left stick pushed right and let go rests
    // at the middle of its axis, a drift of about 0.
    const sticks = page.locator('#stage [data-tile="sticks"]');
    await pad.tilt(0, 0.84);
    await expect(sticks.locator('[data-reading="left"] [data-x]')).not.toHaveText('0.00');
    await pad.tilt(0, 0);
    await expect(sticks.locator('[data-figure="drift"][data-side="left"] [data-drift]')).toHaveText(
      '≈0%'
    );
    await expect(sticks.locator('[data-sticks-note]')).toHaveText(
      '≈ Estimates: this browser gives no calibration for this pad. WebHID in Chrome or Edge ' +
        'reads it, as the app does.'
    );
  });

  test("a pad SDL_GameControllerDB maps is named by its mapping, its sticks' axes among it", async ({
    page
  }) => {
    // A GameSir X5 Lite, which no record covers, but SDL_GameControllerDB's mapping for its ids
    // does: Firefox numbers its sixteen buttons as DirectInput does, and its axes from X on in turn,
    // as SDL counts them.
    await fakeBrowser(page, 'firefox', '3537-1116-GameSir-X5 Lite', {
      mapping: '',
      buttons: 16,
      axes: 6
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    const button = (control: string) =>
      page.locator(`#stage ul.buttons li[data-control="${control}"]`);
    await expect(button('south')).toHaveAttribute('data-pressed', 'true');
    await pad.press(0, false);
    await pad.press(3, true);
    await expect(button('west')).toHaveAttribute('data-pressed', 'true');
    await pad.press(3, false);
    // Its right stick on its fourth and fifth axes, and the two buttons and one it leaves out
    // numbered, with no notice for them.
    await pad.tilt(3, 1);
    await expect(page.locator('.stage .live-pad [data-stick="right"]')).toHaveClass(/moved/);
    await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(3);
    await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  });

  test('a map kept of a pad that names one axis of a stick names nothing, and the pad is named as without it', async ({
    page
  }) => {
    // What Firefox on a Mac kept of a GameSir X5 Lite from a check of every control stopped after
    // its first step: its left stick's x alone, which named nothing, and kept its mapping and the
    // guess from naming it.
    await page.addInitScript(() =>
      localStorage.setItem(
        'padbench.controls',
        JSON.stringify({
          '3537:1116': { name: 'GameSir-X5 Lite', map: { map: { leftx: 'axis2' } } }
        })
      )
    );
    // Its sticks on X, Y, Z and Rz in turn, and its hat after them.
    await fakeBrowser(page, 'firefox', '3537-1116-GameSir-X5 Lite', {
      mapping: '',
      buttons: 16,
      axes: 5,
      rest: [0, 0, 0, 0, 9 / 7]
    });
    const pad = fake(page);
    await pad.reveal([0]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    // Its buttons by its mapping, its left stick on X and Y, and its right stick on Z and Rz, where
    // the mapping places one axis of it, which the guess places whole.
    await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await pad.press(0, false);
    for (const [axis, side] of [
      [0, 'left'],
      [2, 'right']
    ] as const) {
      await pad.tilt(axis, 1);
      await expect(page.locator(`.stage .live-pad [data-stick="${side}"]`)).toHaveClass(/moved/);
      await pad.tilt(axis, 0);
    }
  });

  test('a pad nothing names is guessed at: its sticks by the order of its axes, its buttons from four presses', async ({
    page
  }) => {
    // Ids nothing knows, its twelve buttons numbered as Chrome numbers them, and six axes, X to
    // Rz in turn, its triggers on Rx and Ry, resting at -1.
    await fakeBrowser(page, 'firefox', '1234-5678-USB Gamepad', {
      mapping: '',
      buttons: 12,
      axes: 6,
      rest: [0, 0, 0, -1, -1, 0]
    });
    const pad = fake(page);
    await pad.reveal([]);
    await page.getByRole('tab', { name: 'Controller', exact: true }).click();
    // Its first two axes are its left stick; of the others, the two resting in their middle are
    // its right, and the two resting at -1 its triggers; its buttons stay numbered until it is
    // pressed for.
    await pad.tilt(2, 1);
    await expect(page.locator('.stage .live-pad [data-stick="right"]')).toHaveClass(/moved/);
    await pad.tilt(2, 0);
    await pad.tilt(3, 1);
    await expect(page.locator('#stage ul.buttons li[data-control="left_trigger"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await pad.tilt(3, -1);
    const notice = page.locator('[data-notice="unnamed"]');
    await expect(notice).toContainText(
      "This browser does not say which of this controller's buttons"
    );
    await notice.getByRole('button', { name: 'Guess them from four presses' }).click();
    const dialog = page.getByRole('dialog', { name: 'Guess its buttons' });
    await dialog.getByRole('button', { name: 'Start' }).click();
    const asked = dialog.locator('[data-asked]');
    for (const [step, index] of [
      ['south', 2],
      ['west', 3],
      ['right_shoulder', 5],
      ['start', 9]
    ] as const) {
      await expect(asked).toHaveAttribute('data-asked', step);
      await pad.press(index, true);
      await expect(asked.or(dialog.locator('[data-guess-over]'))).not.toHaveAttribute(
        'data-asked',
        step
      );
      await pad.press(index, false);
    }
    await expect(dialog.locator('[data-guess-over]')).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();
    // Button 2 is then its right face button, as the mappings that agree with the presses say.
    await pad.press(1, true);
    await expect(page.locator('#stage ul.buttons li[data-control="east"]')).toHaveAttribute(
      'data-pressed',
      'true'
    );
    await expect(page.locator('[data-notice="guessed"]')).toContainText('guessed which');
  });
});
