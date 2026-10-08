import { expect, test, type Page } from '@playwright/test';

// The keyboard read as a controller: in a browser, keyboard mode turned on, keys pressed in the
// focused test area, the exit key, and a key mapped anew and remembered; in the app, capture
// turned on and off through a fake engine, with its notice.

/** A control on the drawing, which lights while it is pressed. */
function drawn(page: Page, control: string) {
  return page.locator(`#stage .live-pad [data-control="${control}"]`);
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
