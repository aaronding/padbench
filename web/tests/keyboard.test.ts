import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { GP2040_KEYS } from '../src/lib/input/keymap';

// The keyboard read as a controller: in a browser, keyboard mode turned on, keys pressed in the
// focused test area, the exit key, and a key mapped anew and remembered; the keyboard through
// every part of the screen a pad goes through, its tiles, its details, its layout, the checks and
// the games, the test area going with it; and in the app, capture turned on and off through a
// fake engine, with its notice.

/** A control on the drawing, which lights while it is pressed. */
function drawn(page: Page, control: string) {
  return page.locator(`#stage .live-pad [data-control="${control}"]`);
}

/** A control's tile in the Buttons card. */
function tile(page: Page, control: string) {
  return page.locator(`#stage ul.buttons li[data-control="${control}"]`);
}

/** Turns keyboard mode on, whose toggle shows only with the debugging details until it is offered
 * to all, and gives the keyboard's test area. Keyboard mode is off on every load, so a test that
 * reloads turns it on again with `again`. */
async function keyboardOn(page: Page, again = false): Promise<Locator> {
  if (!again) {
    await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
    await page.goto('/');
  }
  await page.getByRole('button', { name: 'Use a keyboard as a controller' }).click();
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Keyboard');
  return page.getByRole('application', { name: 'Keyboard test area' });
}

/** Presses a key and lets it go. */
async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.keyboard.up(key);
}

test('a keyboard is read as a controller inside its test area', async ({ page }) => {
  // Keyboard mode's toggle shows only with the debugging details, until it is offered to all.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Use a keyboard as a controller' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  // The keyboard is chosen as it comes, so its test area and mapping are in the details.
  const card = page.locator('article.controller', {
    has: page.getByRole('heading', { name: 'Keyboard' })
  });
  await expect(card).toBeVisible();
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Keyboard');
  // Its Controller tab is open, with the test area and mapping; the drawing shows what it presses.
  const south = drawn(page, 'south');
  const up = drawn(page, 'dpad_up');
  await expect(south).not.toHaveClass(/pressed/);

  // Outside the area, a mapped key is the page's, and the keyboard reads nothing.
  await toggle.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(south).not.toHaveClass(/pressed/);
  await page.keyboard.up('ShiftLeft');

  const area = page.getByRole('application', { name: 'Keyboard test area' });
  await area.focus();
  await expect(area).toContainText('Press Escape to leave.');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('ArrowUp');
  await expect(south).toHaveClass(/pressed/);
  await expect(up).toHaveClass(/pressed/);
  await page.keyboard.up('ShiftLeft');
  await expect(south).not.toHaveClass(/pressed/);

  // Escape leaves the area, and releases what was still held.
  await page.keyboard.press('Escape');
  await expect(area).not.toBeFocused();
  await expect(up).not.toHaveClass(/pressed/);
  await page.keyboard.up('ArrowUp');

  // A new key for south, taken from the next key pressed.
  await page.getByText('Key mapping').click();
  await page.getByRole('button', { name: 'Change the key for A' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Change the key for A' }).click();
  await page.keyboard.press('KeyJ');
  await expect(page.locator('tr[data-control="south"] kbd')).toHaveText('J');

  // The keyboard came back under a new id with the new map: the old key no longer presses.
  await area.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(drawn(page, 'south')).not.toHaveClass(/pressed/);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyJ');
  await expect(drawn(page, 'south')).toHaveClass(/pressed/);
  await page.keyboard.up('KeyJ');

  // Tab still leaves the area, since it is not mapped.
  await page.keyboard.press('Tab');
  await expect(area).not.toBeFocused();

  await toggle.click();
  await expect(card).toHaveCount(0);

  // Keyboard mode is off on every load; the map is remembered.
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await page.getByText('Key mapping').click();
  await expect(page.locator('tr[data-control="south"] kbd')).toHaveText('J');
});

interface FakeEngine {
  /** Presses or releases the keyboard's button at `index`, as the engine reports a key. */
  press(index: number, down: boolean): void;
  /** The keyboard commands the page sent, in order. */
  asked: Record<string, string>[];
}

/** Fakes the Tauri host in the page, with an engine that has no pads and captures whatever keys
 * the page maps, answering each keyboard command as the real one does. */
async function fakeEngine(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: { id: number } | undefined;
    let index = 0;
    let seq = 100;
    let keyboard: { id: number; n: number } | undefined;
    let nextDevice = 1;
    const asked: Record<string, string>[] = [];
    const engineNow = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      if (!channel) return;
      callbacks.get(channel.id)?.({ message: JSON.stringify({ ...message, seq: seq++ }), index });
      index++;
    };
    const order = ['south', 'east', 'west', 'north', 'back', 'guide', 'start', 'left_stick'];
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback(callback: Callback) {
        const id = nextId++;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      async invoke(cmd: string, args: Record<string, unknown>) {
        if (cmd === 'engine_attach') {
          channel = args.channel as { id: number };
          index = 0;
          const req = args.req as number;
          setTimeout(() => {
            send({
              type: 'hello',
              req,
              session: 'e2e0000k',
              protocol: '0.5',
              engine: '0.1.0',
              t: engineNow(),
              keyboard: false
            });
            send({ type: 'ack', req, ok: true, code: 'ok' });
          });
          return null;
        }
        const command = args.command as {
          type: string;
          req: number;
          keys?: Record<string, string>;
        };
        if (command.type === 'keyboard') {
          const keys = command.keys!;
          asked.push(keys);
          setTimeout(() => {
            if (keyboard) send({ type: 'removed', id: keyboard.id, t: engineNow() });
            const on = Object.keys(keys).length > 0;
            send({ type: 'keyboard', on });
            keyboard = undefined;
            if (on) {
              keyboard = { id: nextDevice++, n: 0 };
              send({
                type: 'device',
                id: keyboard.id,
                t: engineNow(),
                bus: 'unknown',
                buttons: order.filter((id) => id in keys).map((id) => ({ id })),
                axes: [],
                caps: {
                  buttonChanges: { kind: 'complete' },
                  reportRate: 'none',
                  touch: 'none',
                  motion: 'none',
                  battery: 'none'
                },
                state: { held: [], axes: [] },
                n: 0,
                stream: 'thinned',
                keyboard: true
              });
            }
            send({ type: 'ack', req: command.req, ok: true, code: 'ok' });
          });
          return null;
        }
        setTimeout(() => send({ type: 'clock', req: command.req, t: engineNow() }));
        return null;
      }
    };
    (window as unknown as { fakeEngine: FakeEngine }).fakeEngine = {
      asked,
      press(button, down) {
        if (!keyboard) return;
        send({
          type: 'batch',
          id: keyboard.id,
          n: keyboard.n++,
          b: [[engineNow(), button, down ? 1 : 0]],
          a: []
        });
      }
    };
  });
}

test('a key for a trigger is timed like a button, and one never seen let go of is not', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Use a keyboard as a controller' }).click();
  const area = page.getByRole('application', { name: 'Keyboard test area' });
  const timed = (control: string) => page.locator(`#stage [data-press-times="${control}"] .time`);

  // Held over a second, it reads in seconds; the keyboard's triggers are keys, so no note says a
  // trigger has none.
  await area.focus();
  await page.keyboard.down('KeyV');
  await page.waitForTimeout(1_100);
  await page.keyboard.up('KeyV');
  await expect(timed('left_trigger')).toHaveText(/^1\.\d\ss$/);
  await expect(page.getByText('how fast it is pulled')).toHaveCount(0);

  // Escape lets go of a held key the area then never sees let go of, which times nothing.
  await area.focus();
  await page.keyboard.down('ArrowUp');
  await page.keyboard.press('Escape');
  await page.keyboard.up('ArrowUp');
  await expect(page.locator('#stage ul.buttons li[data-control="dpad_up"]')).toHaveAttribute(
    'data-seen',
    'true'
  );
  await expect(timed('dpad_up')).toHaveCount(0);
});

test('the keyboard plays the SOCD check from its card, its one test area moved into the dialog', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Use a keyboard as a controller' }).click();
  const areas = page.getByRole('application', { name: 'Keyboard test area' });
  const card = page.locator('#stage [data-tile="socd"]');
  const socd = page.locator('#socd');
  await expect(areas).toHaveCount(1);
  // A keyboard's directions are keys pressed apart, so it has the card, saying nothing is known.
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Not checked');

  // Check opens the check in its dialog, which moves the test area there and gives it focus, so
  // the keys are read straight away.
  await card.getByRole('button', { name: 'Check', exact: true }).click();
  const area = socd.getByRole('application', { name: 'Keyboard test area' });
  await expect(area).toBeFocused();
  await expect(areas).toHaveCount(1);
  const step = page.locator('[data-socd-step]');
  const keys = page.keyboard;
  const attack = async (next: string) => {
    await keys.press('ShiftLeft');
    await expect(step).toContainText(next);
  };
  await keys.down('ArrowLeft');
  await keys.down('ArrowRight');
  await attack('Let go of left');
  await keys.up('ArrowLeft');
  await attack('Keep right held, add left');
  await keys.down('ArrowLeft');
  await attack('Let go of right');
  await keys.up('ArrowRight');
  await attack('Let go of everything, hold up');
  await keys.up('ArrowLeft');
  await keys.down('ArrowUp');
  await keys.down('ArrowDown');
  await attack('Let go of up');
  await keys.up('ArrowUp');
  await attack('Keep down held, add up');
  await keys.down('ArrowUp');
  await attack('Let go of down');
  await keys.up('ArrowDown');
  await keys.press('ShiftLeft');

  // A keyboard reports both, and the results are said aloud. The test area goes back under the
  // keyboard's identity, and focus goes to the button, by the results.
  await expect(socd.locator('[data-socd="horizontal"]')).toHaveText('Both reported');
  await expect(socd.locator('[data-socd="vertical"]')).toHaveText('Both reported');
  await expect(socd.locator('[aria-live="polite"]')).toHaveText(
    'Checked. Left + right: Both reported. Up + down: Both reported.'
  );
  await expect(socd.getByRole('button', { name: 'Check again' })).toBeFocused();
  await expect(areas).toHaveCount(1);
  await expect(socd.getByRole('application')).toHaveCount(0);
  // The card says so too, once the dialog is closed.
  await page.locator('[data-dialog="socd"]').getByRole('button', { name: 'Close' }).click();
  await expect(card.locator('[data-socd="horizontal"]')).toHaveText('Both reported');
  await expect(card.getByRole('button', { name: 'Check again' })).toBeVisible();
});

test("the keyboard's keys light its tiles and its drawing while held, a trigger's as a button, with no meter", async ({
  page
}) => {
  const area = await keyboardOn(page);
  // A tile for every mapped control, each dashed until its key is first pressed.
  await expect(page.locator('#stage ul.buttons li[data-control]')).toHaveCount(18);
  await expect(page.locator('#stage ul.buttons li[data-seen="true"]')).toHaveCount(0);

  await area.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(tile(page, 'south')).toHaveAttribute('data-pressed', 'true');
  await expect(tile(page, 'south')).toHaveAttribute('data-seen', 'true');
  await expect(drawn(page, 'south')).toHaveClass(/pressed/);
  await page.keyboard.up('ShiftLeft');
  await expect(tile(page, 'south')).toHaveAttribute('data-pressed', 'false');
  await expect(drawn(page, 'south')).not.toHaveClass(/pressed/);
  // Solid from then on.
  await expect(tile(page, 'south')).toHaveAttribute('data-seen', 'true');

  // A trigger's key pulls it from end to end, so it lights as a button does, and the stage stands
  // no meter beside it, as for any trigger that only clicks.
  await page.keyboard.down('KeyV');
  await expect(drawn(page, 'left_trigger')).toHaveClass(/pressed/);
  await expect(tile(page, 'left_trigger')).toHaveAttribute('data-pressed', 'true');
  await expect(page.locator('#stage [data-meter]')).toHaveCount(0);
  await page.keyboard.up('KeyV');
  await expect(drawn(page, 'left_trigger')).not.toHaveClass(/pressed/);
  await expect(page.locator('#stage ul.buttons li[data-seen="true"]')).toHaveCount(2);
});

test('a key let go and pressed again within 10 ms is a bounce, ringed in its tile and listed in the Raw tab', async ({
  page
}) => {
  const area = await keyboardOn(page);
  await area.focus();
  // Keys pressed through the browser's own input come further apart than a bounce does, so the
  // bounce is played in the page, on the area: south pressed, let go and pressed again 3 ms later.
  await page.evaluate(() => {
    const area = document.activeElement as HTMLElement;
    const key = (type: string) =>
      area.dispatchEvent(
        new KeyboardEvent(type, {
          code: 'ShiftLeft',
          key: 'Shift',
          bubbles: true,
          cancelable: true
        })
      );
    const wait = (ms: number) => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    key('keydown');
    wait(40);
    key('keyup');
    wait(3);
    key('keydown');
    wait(40);
    key('keyup');
  });
  await expect(tile(page, 'south')).toHaveClass(/chattered/);
  await expect(tile(page, 'south').locator('[data-said]')).toContainText('A, chattered');
  await page.getByRole('tab', { name: 'Raw', exact: true }).click();
  const every = page.locator('#details [data-bounces]');
  await every.getByText('Every bounce').click();
  await expect(every.locator('li')).toHaveCount(1);
  await expect(every.locator('li')).toContainText(/A released for \d(\.\d)? ms/);
});

test("the keyboard's Controller tab says what it is and copies its details, and its Raw tab reads its keys live", async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const area = await keyboardOn(page);
  const card = page.locator('article.controller');
  // No name, ids or source to choose of its own, since it is every keyboard at once, and no
  // battery; how it is drawn; and its key mapping and test area under it.
  await expect(card.locator('dl dt')).toHaveText([
    'Name',
    'IDs',
    'Connection',
    'Battery',
    'Layout'
  ]);
  await expect(card.locator('dl dd').nth(0)).toHaveText('—');
  await expect(card.locator('dl dd').nth(1)).toHaveText('—');
  await expect(card.locator('dl dd').nth(2)).toHaveText('Not reported by this source');
  await expect(card.locator('dl dd').nth(3)).toHaveText('Not read through this source');
  await expect(card.locator('[data-layout]')).toContainText('Pad · Xbox');
  await expect(card.locator('[data-source]')).toHaveCount(0);
  await expect(card.locator('[data-question="which-pad"]')).toHaveCount(0);
  await expect(card.getByText('Key mapping')).toBeVisible();

  // Copy details says what it is and what it measures, and names what is not seen yet.
  await area.focus();
  await tap(page, 'ShiftLeft');
  const send = card.locator('[data-send]');
  await send.getByRole('button', { name: 'Copy details' }).click();
  await expect(send.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
    '\r\n',
    '\n'
  );
  expect(copied).toContain('Source: the keyboard');
  expect(copied).toMatch(/^Controller: Keyboard$/m);
  expect(copied).toMatch(/^Key: keyboard$/m);
  expect(copied).toMatch(/^Polling rate: not measurable$/m);
  expect(copied).toMatch(/^Button changes: every one$/m);
  expect(copied).toMatch(/^Controls seen: 1 of 18 · chatter: 0$/m);
  expect(copied).toMatch(/^Not seen yet: B \(east\), /m);
  expect(copied).not.toContain('(south)');

  // The Raw tab says what the source measures, and has the test area over the buttons live, so a
  // key held there shows as its source reports it.
  await page.getByRole('tab', { name: 'Raw', exact: true }).click();
  await expect(card).toContainText('Button changes: every one');
  await expect(card).toContainText('Polling rate: not measurable');
  const south = card.locator('[data-raw-buttons] [data-control="south"]');
  await expect(south.locator('[data-raw]')).toHaveText('B0');
  await expect(south.locator('.value')).toHaveText('0');
  const raw = card.getByRole('application', { name: 'Keyboard test area' });
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);
  await raw.focus();
  await page.keyboard.down('ShiftLeft');
  await expect(south.locator('.value')).toHaveText('1');
  await page.keyboard.up('ShiftLeft');
  await expect(south.locator('.value')).toHaveText('0');
});

test('the keyboard is drawn as a pad until a layout is chosen for it, which it keeps', async ({
  page
}) => {
  await keyboardOn(page);
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  // Nothing a keyboard sends says what board it stands for, so its drawing is a guess.
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);
  const layout = page.locator('#stage').getByRole('button', { name: 'Layout', exact: true });
  await expect(layout).toHaveAttribute('title', 'Pad · Xbox');

  await layout.click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Leverless', exact: true })
    .click();
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-layout', 'leverless');
  await expect(notice).toHaveCount(0);
  await page
    .locator('#stage .frame')
    .getByRole('group', { name: 'Labels', exact: true })
    .getByRole('button', { name: 'PlayStation', exact: true })
    .click();
  await expect(layout).toHaveAttribute('title', 'Leverless · PlayStation');

  // Kept for the keyboard, as a pad's layout is for its device.
  await page.reload();
  await keyboardOn(page, true);
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-layout', 'leverless');
  await expect(layout).toHaveAttribute('title', 'Leverless · PlayStation');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await expect(notice).toHaveCount(0);
});

test("Check every control walks the keyboard through each of its keys, read in the guide's test area", async ({
  page
}, info) => {
  await keyboardOn(page);
  const card = page.locator('article.controller');
  await card.locator('[data-send]').getByRole('button', { name: 'Check every control' }).click();
  const dialog = page.getByRole('dialog', { name: 'Check every control' });
  await dialog.getByRole('button', { name: 'Start' }).click();

  // The test area goes with the steps, and takes focus as the check starts.
  const area = dialog.getByRole('application', { name: 'Keyboard test area' });
  await expect(area).toBeFocused();
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);

  // Each control asked for, by its key in GP2040-CE's map, until every one is done.
  const asked = dialog.locator('[data-asked]');
  const over = dialog.locator('[data-check-over]');
  for (let step = 1; step <= 18; step++) {
    await expect(dialog.locator('[data-progress]')).toHaveText(`Step ${step} of 18`);
    const control = (await asked.getAttribute('data-asked')) as keyof typeof GP2040_KEYS;
    await tap(page, GP2040_KEYS[control]);
  }
  await expect(over).toHaveText('Check over: 18 of 18 done.');
  // Focus in the area, which goes as the check ends, goes to what the guide then offers.
  await expect(dialog.locator('.foot button').first()).toBeFocused();
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);

  // The recording says the keyboard was read, by its controls alone.
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save the recording' }).click();
  const file = await download;
  const path = info.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  const text = readFileSync(path, 'utf8');
  expect(JSON.parse(text.split('\n')[0])).toMatchObject({ type: 'recording', source: 'keyboard' });
  for (const key of ['ShiftLeft', 'KeyV', 'ArrowUp']) expect(text).not.toContain(key);
});

test('the keyboard stands beside a pad, a tab each, and is chosen as it comes and by its tab', async ({
  page
}) => {
  // A DualSense the Gamepad API reads, its buttons pressed by the test.
  await page.addInitScript(() => {
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    let connected = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null, null, null, null]
    });
    (window as unknown as { fakePad: unknown }).fakePad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(index: number, down: boolean) {
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      }
    };
  });
  type Pad = { connect(): void; press(index: number, down: boolean): void };
  const press = async (down: boolean) =>
    page.evaluate((down) => (window as unknown as { fakePad: Pad }).fakePad.press(0, down), down);
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { fakePad: Pad }).fakePad.connect());
  const name = page.locator('#stage [data-pad-name] .name');
  await expect(name).toHaveText('Sony DualSense');

  // Switched on, the keyboard is a controller like any other, with a tab of its own, chosen as it
  // comes.
  const area = await keyboardOn(page, true);
  const tabs = page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
  await expect(tabs).toHaveText(['1 Sony', '2 Keyboard', '']);
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true');

  // While the keyboard is in use, the pad's input does not take the screen from it.
  await area.focus();
  await tap(page, 'ShiftLeft');
  await press(true);
  await press(false);
  await page.waitForTimeout(100);
  await expect(name).toHaveText('Keyboard');

  // Once it has had none for two seconds, the pad's input chooses the pad, and the keyboard's tab
  // chooses it again.
  await page.waitForTimeout(2_100);
  await press(true);
  await expect(name).toHaveText('Sony DualSense');
  await press(false);
  await tabs.nth(1).click();
  await expect(name).toHaveText('Keyboard');
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);
});

test('the fighting-game test watching the keyboard holds its test area, where a command played with keys is performed @games', async ({
  page
}) => {
  await keyboardOn(page);
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Fighting game', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  await expect(dialog.locator('[data-history]')).toBeAttached();
  // The keyboard's one test area is in the dialog, where it is played.
  const area = dialog.getByRole('application', { name: 'Keyboard test area' });
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);
  await area.focus();

  // Down, down and forward, forward, then a punch (Left Control, the left face button): 236P.
  await page.keyboard.down('ArrowDown');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowDown');
  await tap(page, 'ControlLeft');
  await page.keyboard.up('ArrowRight');
  const row = dialog.locator('li[data-motion="236"]');
  await expect(row).toHaveAttribute('data-performed', 'true');
  await expect(row).toContainText('236P,');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');

  // Escape leaves the area, and a second closes the dialog: the area goes back to the keyboard's
  // details.
  await page.keyboard.press('Escape');
  await expect(area).not.toBeFocused();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(
    page.locator('article.controller').getByRole('application', { name: 'Keyboard test area' })
  ).toHaveCount(1);
});

test("the shoot 'em up test watching the keyboard holds its test area, where the arrows fly the plane @games", async ({
  page
}) => {
  await keyboardOn(page);
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: "Shoot 'em up", exact: true }).click();
  const dialog = page.getByRole('dialog', { name: "Shoot 'em up test" });
  const field = dialog.locator('[data-field]');
  await expect(field).toBeVisible();
  const area = dialog.getByRole('application', { name: 'Keyboard test area' });
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(1);
  await area.focus();

  // Up and left together: a diagonal of the d-pad, and the plane flies up and to the left.
  const planeAt = async () => {
    const [x, y] = ((await field.getAttribute('data-plane')) ?? '').split(' ').map(Number);
    return { x, y };
  };
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  const start = await planeAt();
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(async () => (await planeAt()).x).toBeLessThan(start.x);
  await expect.poll(async () => (await planeAt()).y).toBeLessThan(start.y);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowLeft');
  await expect(reading('steering')).toHaveText('D-pad');
  await expect(reading('diagonals')).toHaveText('1 of 4');
});

test('in the app, the engine captures the mapped keys while a notice says so', async ({ page }) => {
  await fakeEngine(page);
  // Keyboard mode's toggle shows only with the debugging details, until it is offered to all.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'live');
  const toggle = page.getByRole('button', { name: 'Use a keyboard as a controller' });
  const notice = page.getByText('Keyboard capture is on.');
  await expect(notice).toHaveCount(0);

  await toggle.click();
  await expect(notice).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const asked = () =>
    page.evaluate(() => (window as unknown as { fakeEngine: FakeEngine }).fakeEngine.asked);
  expect((await asked())[0]).toMatchObject({ south: 'ShiftLeft', dpad_up: 'ArrowUp' });
  // The engine reads the keys wherever focus is, so the page has no test area of its own.
  await expect(page.getByRole('application', { name: 'Keyboard test area' })).toHaveCount(0);

  const card = page.locator('article.controller', {
    has: page.getByRole('heading', { name: 'Keyboard' })
  });
  const south = drawn(page, 'south');
  await page.evaluate(() =>
    (window as unknown as { fakeEngine: FakeEngine }).fakeEngine.press(0, true)
  );
  await expect(south).toHaveClass(/pressed/);

  await page.getByRole('button', { name: 'Turn keyboard capture off' }).click();
  await expect(notice).toHaveCount(0);
  await expect(card).toHaveCount(0);
  expect((await asked())[1]).toEqual({});
});
