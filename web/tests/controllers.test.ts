import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// One pad's presses and axes shown by the same component from both sources: the Gamepad API, faked in the
// page, and the engine, behind a fake Tauri host that speaks the real protocol. Together they
// stand in for pressing a real pad in Chrome and in the app.

interface FakePad {
  /** Plugs in a pad at `slot`, 0 unless given. */
  connect(slot?: number): void;
  /** Presses or releases a button of the pad in slot 0, stamped `at`, in page milliseconds, or
   * now. */
  press(index: number, down: boolean, at?: number): void;
  /** Sets how far a button of the pad in slot 0 is pulled, from 0 to 1, as a trigger is. */
  pull(index: number, value: number): void;
  /** Moves an axis of the pad in slot 0, from -1 to 1, as a stick does; up is negative. */
  tilt(index: number, value: number): void;
}

interface FakeEngine {
  press(down: boolean): void;
  /** Presses or lets go of the button at `index` of the pad's declaration, now. */
  button(index: number, down: boolean): void;
  /** Sends an axis row with the left trigger at `value`, from 0 to 255. */
  pullLeft(value: number): void;
  /** Sends an axis row with every axis at the given raw values, in the device's order. */
  move(values: number[]): void;
  /** Sends the pad's rate, as the engine does once a second. */
  rate(hz: number, kind: string): void;
  /** Sends a raw input report, in hexadecimal, as the HID reader passes it on. */
  report(id: number, data: string): void;
  /** Sends `count` rows of the pad at rest, `stepUs` apart, in one batch. */
  still(count: number, stepUs: number): void;
  /** Sends a touch row's and a motion row's values, now, and a battery reading. */
  extras(touch: number[], motion: number[], level: number, status: string): void;
  /** Sends `seconds` of a pad lying as a motion row's values say, a row every 4 ms with the
   * sensors' clock moving on at 3 MHz, as a DualSense reports over USB, in one batch: from now,
   * so the rows sent after it come later still. */
  lie(motion: number[], seconds: number): void;
  /** Sends the left stick round its edge once, a row every 2 ms, in one batch. */
  circle(): void;
  /** Presses A, lets it go, and presses it again 3 ms later: a bounce. Then lets it go. */
  bounce(): void;
  /** The streams the page asked for, in order. */
  asked: string[];
  /** The rumbles the page asked for, in order, each acked ok unless `refuseRumbles`. */
  rumbles: Record<string, unknown>[];
  refuseRumbles: boolean;
  /** The lights and trigger effects the page set, in order, each acked ok. */
  writes: Record<string, unknown>[];
  /** The tones the page asked for, in order, each acked ok. */
  tones: Record<string, unknown>[];
  /** Sends the pad's device line again, under its id, with these caps, as the engine does when
   * what it can write to the pad changes. */
  recap(caps: Record<string, unknown>): void;
}

type Fakes = { fakePad: FakePad; fakeEngine: FakeEngine };

const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const XBOX_360 = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

/** An Xbox pad's controls as the page lists them, whichever source read it. */
const XBOX_LABELS = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'View',
  'Menu',
  'LS',
  'RS',
  '↑',
  '↓',
  '←',
  '→',
  'Xbox'
];

/** The engine's declaration of an XInput pad, from the samples every side's tests read. */
function xinputDevice(): Record<string, unknown> {
  const devices = new URL('../../shared/protocol/messages/devices.jsonl', import.meta.url);
  return readFileSync(devices, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === 4);
}

/** The engine's declarations of Xbox pads with trigger motors, from the samples: an Xbox Wireless
 * Controller through XInput, before the engine has found the interface its trigger motors are
 * written through and after, and an Xbox One pad over Bluetooth. */
function xboxDevices(): Record<'waiting' | 'bluetooth' | 'found', Record<string, unknown>> {
  const sample = new URL('../../shared/protocol/messages/trigger-rumble.jsonl', import.meta.url);
  const [waiting, bluetooth, found] = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((message) => message.type === 'device');
  return { waiting, bluetooth, found };
}

/** The engine's declaration of a DualSense read through its HID reader, from the samples. */
function hidDevice(): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/hid.jsonl', import.meta.url);
  return readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
}

/** Waits until the page has polled the Gamepad API again, so a check that nothing changed
 * checks the new value rather than passing before it was read. */
async function afterPoll(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}

async function expectPressed(page: Page, control: string, pressed: boolean): Promise<void> {
  const chip = page.locator(`ul.buttons li[data-control="${control}"]`);
  await expect(chip).toHaveAttribute('data-pressed', String(pressed));
  if (pressed) await expect(chip).toContainText('pressed');
  else await expect(chip).not.toContainText('pressed');
}

/** Fakes the Gamepad API in the page, with every pad one that `Gamepad.id` names `id` and that
 * has 17 buttons. By default it is a standard one with four axes, as Chrome gives DualShock 4 and
 * Xbox pads; `mapping` and `axes` make it a pad the browser cannot map. */
async function fakeGamepads(
  page: Page,
  id = DS4,
  { mapping = 'standard', axes = 4 }: { mapping?: GamepadMappingType; axes?: number } = {}
): Promise<void> {
  await page.addInitScript(
    ({ id, mapping, axes }) => {
      const makePad = (index: number) => ({
        id,
        index,
        connected: true,
        mapping,
        timestamp: 0,
        axes: Array.from({ length: axes }, () => 0),
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
      });
      type Pad = ReturnType<typeof makePad>;
      const slots: (Pad | null)[] = [null, null, null, null];
      Object.defineProperty(Navigator.prototype, 'getGamepads', {
        configurable: true,
        // A new array each call, as every browser gives.
        value: () => [...slots]
      });
      const set = (index: number, pressed: boolean, value: number, at = performance.now()) => {
        const pad = slots[0]!;
        pad.buttons[index] = { pressed, touched: pressed, value };
        pad.timestamp = at;
      };
      (window as unknown as Fakes).fakePad = {
        connect(slot = 0) {
          const pad = makePad(slot);
          slots[slot] = pad;
          // GamepadEvent needs a real Gamepad, so the event is a plain one carrying the fake.
          const event = new Event('gamepadconnected');
          Object.defineProperty(event, 'gamepad', { value: pad });
          window.dispatchEvent(event);
        },
        press(index, down, at) {
          set(index, down, down ? 1 : 0, at);
        },
        // Chrome reports a trigger as pressed past its own threshold, which the page ignores.
        pull(index, value) {
          set(index, value > 0.1, value);
        },
        tilt(index, value) {
          const pad = slots[0]!;
          pad.axes[index] = value;
          pad.timestamp = performance.now();
        }
      };
    },
    { id, mapping, axes }
  );
}

/** Fakes the Tauri host in the page, with an engine that has one pad, at rest: the XInput pad of
 * the samples unless another is given. */
async function fakeEngine(page: Page, declaration = xinputDevice()): Promise<void> {
  await page.addInitScript((declared) => {
    // Tauri's page side: callbacks by id, which a Channel registers, and invoke. The host sends a
    // Channel message as { message, index }, as the real one does.
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: { id: number } | undefined;
    let index = 0;
    let seq = 100;
    let changes = 0;
    // The engine's clock runs far from the page's, as a real one does.
    const engineNow = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      if (!channel) return;
      callbacks.get(channel.id)?.({ message: JSON.stringify({ ...message, seq: seq++ }), index });
      index++;
    };
    const axes = (declared.axes as unknown[]).map(() => 0);
    // At rest, keeping any touch, motion and battery the declaration's state carries.
    const state = declared.state as Record<string, unknown>;
    const device = { ...declared, id: 1, state: { ...state, held: [], axes } };
    /** When the last axis row was sent, so every row comes after the one before, as a real
     * engine's do. */
    let lastRow = 0;
    const rowTime = () => (lastRow = Math.max(engineNow(), lastRow + 1));
    /** The same for the touch, motion and battery rows. */
    let lastExtra = 0;
    const extraTime = () => (lastExtra = Math.max(engineNow(), lastExtra + 1));
    // Every attach resets the pad to thinned, as the engine does.
    let stream = 'thinned';
    const asked: string[] = [];
    const rumbles: Record<string, unknown>[] = [];
    const writes: Record<string, unknown>[] = [];
    const tones: Record<string, unknown>[] = [];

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
              session: 'e2e00001',
              protocol: '0.1',
              engine: '0.1.0',
              t: engineNow(),
              keyboard: false
            });
            stream = 'thinned';
            send({ ...device, t: engineNow() - 10, n: changes, stream });
            send({ type: 'ack', req, ok: true, code: 'ok' });
          });
          return null;
        }
        if (cmd === 'engine_send') {
          const command = args.command as { type: string; req: number; stream?: string };
          if (command.type === 'rumble') {
            rumbles.push(command);
            const ok = !(window as unknown as Fakes).fakeEngine.refuseRumbles;
            const code = ok ? 'ok' : 'invalid_command';
            setTimeout(() => send({ type: 'ack', req: command.req, ok, code }));
            return null;
          }
          if (command.type === 'light' || command.type === 'trigger') {
            writes.push(command);
            setTimeout(() => send({ type: 'ack', req: command.req, ok: true, code: 'ok' }));
            return null;
          }
          if (command.type === 'tone') {
            tones.push(command);
            setTimeout(() => send({ type: 'ack', req: command.req, ok: true, code: 'ok' }));
            return null;
          }
          if (command.type === 'stream') {
            // As the engine answers: the device line with its new stream, then the ack.
            asked.push(command.stream!);
            stream = command.stream!;
            setTimeout(() => {
              send({ ...device, t: engineNow(), n: changes, stream });
              send({ type: 'ack', req: command.req, ok: true, code: 'ok' });
            });
            return null;
          }
          setTimeout(() => send({ type: 'clock', req: command.req, t: engineNow() }));
          return null;
        }
        throw 'invalid_command';
      }
    };
    (window as unknown as Fakes).fakeEngine = {
      asked,
      rumbles,
      refuseRumbles: false,
      writes,
      tones,
      recap(caps) {
        Object.assign(device, { caps });
        send({ ...device, t: engineNow(), n: changes, stream });
      },
      press(down) {
        send({ type: 'batch', id: 1, n: changes++, b: [[engineNow(), 0, down ? 1 : 0]], a: [] });
      },
      button(index, down) {
        const b = [[engineNow(), index, down ? 1 : 0]];
        send({ type: 'batch', id: 1, n: changes++, b, a: [] });
      },
      pullLeft(value) {
        // The XInput pad's axes: the sticks, then the left and right triggers.
        send({ type: 'batch', id: 1, n: changes, b: [], a: [[rowTime(), 0, 0, 0, 0, value, 0]] });
      },
      move(values) {
        send({ type: 'batch', id: 1, n: changes, b: [], a: [[rowTime(), ...values]] });
      },
      still(count, stepUs) {
        // A pad at rest, a row every stepUs from now on, after any row sent before.
        const now = Math.max(engineNow(), lastRow + 1);
        lastRow = now + (count - 1) * stepUs;
        const rows = Array.from({ length: count }, (_, i) => [now + i * stepUs, ...axes]);
        send({ type: 'batch', id: 1, n: changes, b: [], a: rows });
      },
      rate(hz, kind) {
        send({ type: 'rate', id: 1, t: engineNow(), hz, kind, windowUs: 1_000_000 });
      },
      report(id, data) {
        send({ type: 'batch', id: 1, n: changes, b: [], a: [], r: [{ t: engineNow(), id, data }] });
      },
      circle() {
        const start = Math.max(engineNow(), lastRow + 1);
        lastRow = start + 359 * 2000;
        const rows = Array.from({ length: 360 }, (_, i) => {
          const a = (i / 360) * 2 * Math.PI;
          const row = [...axes];
          row[0] = Math.round(Math.cos(a) * 32767);
          row[1] = Math.round(Math.sin(a) * 32767);
          return [start + i * 2000, ...row];
        });
        send({ type: 'batch', id: 1, n: changes, b: [], a: rows });
      },
      bounce() {
        const now = engineNow();
        const b = [
          [now, 0, 1],
          [now + 40_000, 0, 0],
          [now + 43_000, 0, 1],
          [now + 80_000, 0, 0]
        ];
        send({ type: 'batch', id: 1, n: changes, b, a: [] });
        changes += b.length;
      },
      extras(touch, motion, level, status) {
        const t = extraTime();
        const p = { t, level, status };
        send({
          type: 'batch',
          id: 1,
          n: changes,
          b: [],
          a: [],
          c: [[t, ...touch]],
          m: [[t, ...motion]],
          p
        });
      },
      lie(motion, seconds) {
        const start = extraTime();
        const m = Array.from({ length: Math.round((seconds * 1_000_000) / 4000) }, (_, i) => [
          start + i * 4000,
          ...motion.slice(0, 6),
          (motion[6] + i * 12_000) % 2 ** 32
        ]);
        lastExtra = m[m.length - 1][0];
        send({ type: 'batch', id: 1, n: changes, b: [], a: [], m });
      }
    };
  }, declaration);
}

/** Where a stick's dot is from the centre of its square, in pixels: right and down are positive. */
async function dotOffset(page: Page, side: 'left' | 'right'): Promise<{ x: number; y: number }> {
  return page.locator(`.readout [data-stick="${side}"] .gate`).evaluate((gate) => {
    const square = gate.getBoundingClientRect();
    const dot = gate.querySelector('.dot')!.getBoundingClientRect();
    // Whole pixels, and + 0 so that a hair left of centre reads as 0 rather than -0.
    const px = (n: number) => Math.round(n) + 0;
    return {
      x: px(dot.x + dot.width / 2 - (square.x + square.width / 2)),
      y: px(dot.y + dot.height / 2 - (square.y + square.height / 2))
    };
  });
}

/** An axis's value as the readout shows it: a percentage, then the raw value in brackets. */
function axisValue(page: Page, axis: string) {
  return page.locator(`[data-axis="${axis}"] .value`);
}

/** The status bar, which carries every source's status as a data attribute. */
function status(page: Page) {
  return page.locator('footer.status');
}

async function waitForEngine(page: Page): Promise<void> {
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  // XInput gives no name.
  await expect(page.getByRole('heading', { name: 'Unnamed controller' })).toBeVisible();
}

async function connectGamepad(page: Page): Promise<void> {
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
}

/** Opens a tab of the chosen controller's details. */
/** What the vibration test shows at a moment: the words beside Vibrate, the drawing's data-motors,
 * and how many of its motors are drawn. */
type VibrationShown = [said: string, motors: string | null, drawn: number];

/**
 * Records what the vibration test shows each time it changes, from now on: the words beside
 * Vibrate, and the drawing's motors, as one moment. Read after the test, it checks the test's whole
 * course, each step and each rest between, without racing its timers.
 */
async function watchVibration(page: Page): Promise<() => Promise<VibrationShown[]>> {
  await page.evaluate(() => {
    const seen: [string, string | null, number][] = [];
    const look = () => {
      const said = document.querySelector('#stage .pad-tools .said')?.textContent ?? '';
      const drawing = document.querySelector('#stage .pad-drawing');
      const motors = drawing?.getAttribute('data-motors') ?? null;
      const drawn = [...(drawing?.querySelectorAll('[data-motor]') ?? [])].filter(
        (motor) => getComputedStyle(motor).display !== 'none'
      ).length;
      const last = seen.at(-1);
      if (!last || last[0] !== said || last[1] !== motors || last[2] !== drawn) {
        seen.push([said, motors, drawn]);
      }
    };
    look();
    new MutationObserver(look).observe(document.querySelector('#stage')!, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-motors']
    });
    (window as unknown as { vibration: typeof seen }).vibration = seen;
  });
  return () =>
    page.evaluate(() => (window as unknown as { vibration: VibrationShown[] }).vibration);
}

/** The vibration test's whole course, as watchVibration records it: each step named and its
 * motors drawn and playing, then resting, and both gone once it ends. */
const VIBRATION_TEST: VibrationShown[] = [
  ['', null, 0],
  ['Left motor', 'left', 2],
  ['Left motor', 'still', 2],
  ['Right motor', 'right', 2],
  ['Right motor', 'still', 2],
  ['Both motors', 'both', 2],
  ['', null, 0]
];

async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name, exact: true }).click();
}

/** The controller tabs in the top bar. */
function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
}

test('a press read through the Gamepad API shows as pressed', async ({ page }) => {
  await fakeGamepads(page);
  await connectGamepad(page);

  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  await expect(page.getByText('Wireless Controller connected.')).toBeAttached();
  await expect(page.locator('[data-landing]')).toHaveCount(0);
  await expectPressed(page, 'south', false);

  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, true));
  await expectPressed(page, 'south', true);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, false));
  await expectPressed(page, 'south', false);
});

test('a trigger pulled through the Gamepad API shows as pressed', async ({ page }) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  // A Sony pad, by its vendor id, so its trigger is L2; where it sits in the report shows only
  // with the debugging details.
  const lt = page.locator('ul.buttons li[data-control="left_trigger"]');
  await expect(lt.locator('.name')).toHaveText('L2');
  await expect(lt.locator('.raw')).toHaveCount(0);
  await expectPressed(page, 'left_trigger', false);

  // Between the release and press points, from rest: not yet pressed.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.12));
  await afterPoll(page);
  await expectPressed(page, 'left_trigger', false);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expectPressed(page, 'left_trigger', true);
  // Back between them: still pressed, until it falls below the release point.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.12));
  await afterPoll(page);
  await expectPressed(page, 'left_trigger', true);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0));
  await expectPressed(page, 'left_trigger', false);
  await expectPressed(page, 'right_trigger', false);
});

test('two pads of one model are told apart, and each connect is announced', async ({ page }) => {
  await fakeGamepads(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect(0));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect(1));

  // Each has a tab by its place and its brand, and the first to connect is chosen; the details
  // name each as it reports itself.
  await expect(tabs(page)).toHaveText(['1 Sony', '2 Sony', '']);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Wireless Controller 1' })
  ).toBeVisible();
  await tabs(page).nth(1).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Wireless Controller 2' })
  ).toBeVisible();
  const live = page.locator('[aria-live="polite"]');
  await expect(live.locator('p')).toHaveText([
    'Wireless Controller connected.',
    'Wireless Controller 2 connected.'
  ]);
});

test('a notice says how long the browser passed on nothing while the tab was hidden', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  const visibility = (state: 'hidden' | 'visible') =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  // A quick switch away and back says nothing; a longer one says how long.
  await visibility('hidden');
  await visibility('visible');
  await expect(page.locator('[data-notice="hidden"]')).toHaveCount(0);
  await visibility('hidden');
  await page.waitForTimeout(1_200);
  await visibility('visible');
  const notice = page.locator('[data-notice="hidden"]');
  await expect(notice).toContainText(
    'While this tab was hidden, minimised or covered, the browser passed on no controller input for 1 second'
  );

  // Its X dismisses it.
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('[data-notice]')).toHaveCount(0);
});

test('a press read through the engine shows as pressed', async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  await expectPressed(page, 'south', false);

  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.press(true));
  await expectPressed(page, 'south', true);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.press(false));
  await expectPressed(page, 'south', false);
});

test('a trigger pulled through the engine shows as pressed', async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const lt = page.locator('ul.buttons li[data-control="left_trigger"]');
  await expect(lt.locator('.name')).toHaveText('LT');
  await expect(lt.locator('.raw')).toHaveCount(0);
  await expectPressed(page, 'left_trigger', false);

  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(200));
  await expectPressed(page, 'left_trigger', true);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(0));
  await expectPressed(page, 'left_trigger', false);
});

test('an XInput pad read through the engine shows its rate as state changes', async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  // The Polling rate tile says what XInput counts: state changes, not reports.
  const tile = page.locator('[data-tile="rate"]');
  await expect(tile).toContainText('Counting…');
  await openTab(page, 'Controller');
  const card = page.locator('article.controller');
  await expect(card.locator('[data-rate]')).toHaveText('State changes: counting…');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.rate(212, 'state_changes'));
  await expect(card.locator('[data-rate]')).toHaveText('State changes: 212 a second');
  await expect(tile).toContainText('212 Hz');
  await expect(tile).toContainText('Highest 212 Hz');
  await expect(tile).toContainText('State changes, not reports');
  // XInput passes on no raw reports, and the engine's pads are not WebHID's to stop.
  await expect(card.getByText('Raw reports')).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Forget in WebHID' })).toHaveCount(0);
});

test("a DualSense read by the engine's HID reader shows its bus, rate and raw reports", async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  // Its connection and battery below the drawing: full, which is 100% whatever its level bits
  // say, as the capture's 0x29 says 9.
  await expect(page.locator('.stage .pad-status')).toHaveText(/USB\s*100%/);
  await openTab(page, 'Controller');
  const card = page
    .locator('article.controller')
    .filter({ has: page.getByRole('heading', { name: 'DualSense Wireless Controller' }) });
  await expect(card).toContainText('USB');
  await expect(card.locator('[data-rate]')).toHaveText('Report rate: counting…');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.rate(250, 'reports'));
  await expect(card.locator('[data-rate]')).toHaveText('Report rate: 250 Hz');
  await expect(page.locator('[data-tile="rate"]')).toContainText('250 Hz');

  // The raw report view, fed by the reports the engine passes on.
  await card.getByText('Raw reports').click();
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.report(1, 'ab' + '00'.repeat(62))
  );
  const table = card.locator('.raw-reports table');
  await expect(table.locator('caption')).toHaveText('Report 0x01: 63 bytes');
  await expect(table.locator('td').first()).toHaveText('ab');
  await expect(card.getByRole('button', { name: 'Forget in WebHID' })).toHaveCount(0);
});

test("the debugging details count an engine pad's samples and turn its thinning off", async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeEngine(page);
  await waitForEngine(page);
  await openTab(page, 'Debug');
  const card = page.locator('article.controller');
  const samples = card.locator('[data-samples]');
  const full = card.getByRole('checkbox', { name: 'Send every sample (no thinning)' });
  await expect(samples).toHaveText('Counting…');
  await expect(full).not.toBeChecked();

  // A second of rows, 4 ms apart, as thinning sends a pad at rest.
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(251, 4000));
  await expect(samples).toHaveText('250 a second');

  // The engine answers with the pad's device line, and the count starts again for its new stream.
  await full.check();
  await expect(full).toBeChecked();
  // The box changes at once, and the engine's answer comes after: rows sent before it would be
  // counted for the old stream. A timer set now runs after the fake engine's answer.
  await page.waitForFunction(() => (window as unknown as Fakes).fakeEngine.asked.length === 1);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(1001, 1000));
  await expect(samples).toHaveText('1000 a second');
  await full.uncheck();
  await expect(full).not.toBeChecked();
  expect(await page.evaluate(() => (window as unknown as Fakes).fakeEngine.asked)).toEqual([
    'full',
    'thinned'
  ]);
});

test('a pad read through the Gamepad API has no thinning to turn off', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Debug');
  await expect(page.getByText('What the source reported')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('Samples received')).toHaveCount(0);
  // Nor any touchpad, motion or battery, which the Gamepad API never gives.
  for (const extra of ['touch', 'motion', 'battery']) {
    await expect(page.locator(`[data-${extra}]`)).toHaveText('Not read through this source');
  }
});

test("the debugging details show an engine DualSense's touchpad, motion and battery", async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await openTab(page, 'Debug');
  const card = page.locator('article.controller');
  // The state the sample gives, from the USB capture's pad at rest: no finger down, lying still
  // near 1 g, and the battery full, at 10 of 10 whatever its level bits say.
  await expect(card.locator('[data-touch]')).toHaveText('No finger');
  await expect(card.locator('[data-motion]')).toHaveText(
    'Gyroscope -0.2, -2.6, -2.3 °/s; accelerometer 0.10, 0.87, -0.46 g'
  );
  await expect(card.locator('[data-battery]')).toHaveText('Level 10 of 10, full');
  await expect(card.locator('[data-motion-samples]')).toHaveText('Counting…');

  // A finger lands, the pad turns, and it starts charging.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [4, 968, 661, -1, 0, 0],
      [1638, 0, 0, 0, 0, -8192, 1],
      7,
      'charging'
    )
  );
  await expect(card.locator('[data-touch]')).toHaveText('Finger 4 at 968, 661');
  await expect(card.locator('[data-motion]')).toHaveText(
    'Gyroscope 100.0, 0.0, 0.0 °/s; accelerometer 0.00, 0.00, -1.00 g'
  );
  await expect(card.locator('[data-battery]')).toHaveText('Level 7 of 10, charging');
});

test('an Xbox pad lists the same controls in the same order from both sources', async ({
  page,
  context
}) => {
  const labels = (on: Page) => on.locator('ul.buttons li[data-control] .name');

  await fakeGamepads(page, XBOX_360);
  await connectGamepad(page);
  await expect(labels(page)).toHaveText(XBOX_LABELS);

  // The app's page beside it, with the engine's declaration of the same pad.
  const app = await context.newPage();
  await fakeEngine(app);
  await waitForEngine(app);
  await expect(labels(app)).toHaveText(XBOX_LABELS);
});

test('a Sony pad is labelled as a PlayStation pad, in its list, its readout and its drawing', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  const labels = page.locator('ul.buttons li[data-control] .name');
  await expect(labels.first()).toHaveText('✕');
  await expect(page.locator('ul.buttons li[data-control="left_shoulder"] .name')).toHaveText('L1');
  await openTab(page, 'Sticks');
  await expect(page.locator('[data-axis="right_trigger"] .label')).toHaveText('R2');
  // Where it sits in the report is for the debugging details alone.
  await expect(page.locator('[data-axis="right_trigger"] .raw')).toHaveCount(0);
  // PlayStation's pad has a touchpad; Xbox's does not.
  await expect(page.locator('.pad-drawing [data-control="touchpad"]')).toHaveCount(1);
});

test('a stick moved through the Gamepad API shows how far, with its raw values, and up is up', async ({
  page
}) => {
  // Where each axis sits in the report shows with the debugging details.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Sticks');
  const left = page.locator('.readout [data-stick="left"]');
  await expect(left.locator('figcaption')).toHaveText('Left stick');
  await expect(left.locator('[data-axis="leftx"] .raw')).toHaveText('A0');
  await expect(left.locator('[data-axis="lefty"] .raw')).toHaveText('A1');
  await expect(axisValue(page, 'leftx')).toHaveText('0% (0)');
  await expect(axisValue(page, 'lefty')).toHaveText('0% (0)');
  expect(await dotOffset(page, 'left')).toEqual({ x: 0, y: 0 });

  // The Gamepad API's up is negative: the dot goes up, and the percentage counts up as positive,
  // as it does for the same pad read through the engine.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(1, -1));
  await expect(axisValue(page, 'lefty')).toHaveText('100% (-1)');
  await expect.poll(async () => (await dotOffset(page, 'left')).y).toBeLessThan(-20);
  expect((await dotOffset(page, 'left')).x).toBe(0);

  // Right, by the float the API gives, shown raw to four places.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0.123456789));
  await expect(axisValue(page, 'leftx')).toHaveText('12.3% (0.1235)');
  await expect.poll(async () => (await dotOffset(page, 'left')).x).toBeGreaterThan(0);

  // At full travel on one axis the dot sits on the circle that marks full travel in any
  // direction, which is round, and a diagonal carries it past the circle, into the corner.
  const circle = await left.locator('.full').evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return { width, height };
  });
  expect(circle.width).toBeCloseTo(circle.height, 1);
  // Whole pixels, as dotOffset measures.
  const radius = Math.round(circle.width / 2);
  const tilt = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        (window as unknown as Fakes).fakePad.tilt(0, x);
        (window as unknown as Fakes).fakePad.tilt(1, y);
      },
      [x, y]
    );
  await tilt(1, 0);
  await expect.poll(() => dotOffset(page, 'left')).toEqual({ x: radius, y: 0 });
  await tilt(0, 1);
  await expect.poll(() => dotOffset(page, 'left')).toEqual({ x: 0, y: radius });
  await tilt(1, 1);
  await expect.poll(() => dotOffset(page, 'left')).toEqual({ x: radius, y: radius });
  await tilt(0.123456789, -1);

  // The other stick has not moved.
  expect(await dotOffset(page, 'right')).toEqual({ x: 0, y: 0 });
  await expect(axisValue(page, 'rightx')).toHaveText('0% (0)');

  // A trigger's raw value is its button's, from 0 to 1.
  await expect(page.locator('[data-axis="left_trigger"] .raw')).toHaveText('B6');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expect(axisValue(page, 'left_trigger')).toHaveText('50% (0.5)');

  // Nothing in the readout is a live region, so a moving stick is not read out every frame.
  await expect(page.locator('.readout [aria-live]')).toHaveCount(0);
});

test('the Sticks tab marks the lowest and highest each axis reached', async ({ page }) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Sticks');
  const gate = page.locator('.readout [data-stick="left"] .gate');
  // Nothing is marked before the axis has moved.
  await expect(gate.locator('.tick')).toHaveCount(4);
  for (const tick of await gate.locator('.tick').all()) await expect(tick).toBeHidden();

  // Left to half its travel, then right to three quarters: the ticks sit where the dot went.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, -0.5));
  await afterPoll(page);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0.75));
  await expect(gate.locator('.tick.x[data-low]')).toHaveCSS('--at', '-0.5');
  await expect(gate.locator('.tick.x[data-high]')).toHaveCSS('--at', '0.75');
  await expect(gate.locator('.tick.x[data-high]')).toBeVisible();
  await expect(gate.locator('.tick.y[data-low]')).toHaveCSS('--at', '0');
  await expect(page.locator('[data-axis="leftx"] .range')).toHaveText('Lowest -50%, highest 75%');

  // A trigger's highest, marked on its bar.
  const bar = page.locator('[data-axis="left_trigger"] .bar');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.6));
  await afterPoll(page);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0));
  await expect(bar.locator('.tick[data-high]')).toHaveCSS('--at', '0.6');
  await expect(bar.locator('.tick[data-low]')).toHaveCSS('--at', '0');
});

test('an axis row from the engine shows how far, with its raw integers, and up is up', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeEngine(page);
  await waitForEngine(page);
  await openTab(page, 'Sticks');
  const left = page.locator('.readout [data-stick="left"]');
  await expect(left.locator('[data-axis="leftx"] .raw')).toHaveText('sThumbLX');
  await expect(left.locator('[data-axis="lefty"] .raw')).toHaveText('sThumbLY');
  await expect(page.locator('[data-axis="left_trigger"] .label')).toHaveText('LT');
  await expect(page.locator('[data-axis="left_trigger"] .raw')).toHaveText('bLeftTrigger');
  await expect(page.getByText('the solid mark is where it counts as pressed (18%')).toBeVisible();

  // XInput's up is positive, which the engine declares inverted: the dot still goes up, and the
  // percentage reads as it does for the same pad in the browser.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.move([-12000, 32767, 0, 0, 128, 0])
  );
  await expect(axisValue(page, 'leftx')).toHaveText('-36.6% (-12000)');
  await expect(axisValue(page, 'lefty')).toHaveText('100% (32767)');
  await expect(axisValue(page, 'left_trigger')).toHaveText('50.2% (128)');
  await expect(axisValue(page, 'right_trigger')).toHaveText('0% (0)');
  const offset = await dotOffset(page, 'left');
  expect(offset.y).toBeLessThan(-20);
  expect(offset.x).toBeLessThan(0);
  expect(await dotOffset(page, 'right')).toEqual({ x: 0, y: 0 });

  // Half its travel fills half the bar.
  const fill = await page
    .locator('[data-axis="left_trigger"] .bar')
    .evaluate((bar) => bar.querySelector('.fill')!.clientWidth / bar.clientWidth);
  expect(fill).toBeCloseTo(128 / 255, 1);
});

test('a stick pushed all the way does not make the page scroll sideways', async ({ page }) => {
  // A narrow window with large text, as on a phone, puts the right stick's square by the edge.
  await page.setViewportSize({ width: 320, height: 800 });
  await fakeGamepads(page);
  await connectGamepad(page);
  // On a phone the readout is in the Sticks tab, along the bottom.
  await page
    .getByRole('navigation', { name: 'Sections' })
    .getByRole('button', { name: 'Sticks' })
    .click();
  await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
  const overflow = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
  await expect(axisValue(page, 'rightx')).toHaveText('0% (0)');
  const atRest = await overflow();

  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 1));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(2, 1));
  await expect(axisValue(page, 'rightx')).toHaveText('100% (1)');
  await expect.poll(async () => (await dotOffset(page, 'right')).x).toBeGreaterThan(20);
  expect(await overflow()).toBe(atRest);
});

test('a pad the browser cannot map names its axes for what they are', async ({ page }) => {
  await fakeGamepads(page, 'Generic USB Joystick', { mapping: '', axes: 3 });
  await connectGamepad(page);
  await openTab(page, 'Sticks');

  const group = page.getByRole('group', { name: 'Axes of Generic USB Joystick' });
  await expect(group).toBeVisible();
  await expect(group.locator('[data-stick]')).toHaveCount(0);
  await expect(group.locator('.raw')).toHaveText(['A0', 'A1', 'A2']);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(2, -0.5));
  await expect(axisValue(page, 'axis2')).toHaveText('-50% (-0.5)');
});

test('A B X Y Y B A on the pad shows the debugging details, and again hides them', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  // The details are the Debug tab, there only once the sequence shows it.
  const debug = page.getByRole('tab', { name: 'Debug' });
  await expect(debug).toHaveCount(0);

  // Standard buttons 0 to 3 are A, B, X and Y; each press and release waits for the page to see it.
  const sequence = async () => {
    for (const index of [0, 1, 2, 3, 3, 1, 0]) {
      await page.evaluate((i) => (window as unknown as Fakes).fakePad.press(i, true), index);
      await afterPoll(page);
      await page.evaluate((i) => (window as unknown as Fakes).fakePad.press(i, false), index);
      await afterPoll(page);
    }
  };

  await sequence();
  await expect(debug).toBeVisible();
  await expect(page.getByText('Debugging details shown.')).toBeAttached();
  await debug.click();
  await expect(page.getByText('What the source reported')).toBeVisible();
  await expect(page.getByText('"standard"')).toBeVisible();
  // The status bar says so, with a button that hides them.
  await expect(status(page)).toContainText('Debugging details on');

  // Remembered in this browser: a reload keeps them shown.
  await page.reload();
  await connectGamepad(page);
  await expect(debug).toBeVisible();

  await sequence();
  await expect(debug).toHaveCount(0);

  // The status bar's button hides them too.
  await sequence();
  await expect(debug).toBeVisible();
  await status(page).getByRole('button', { name: 'Turn off the debugging details' }).click();
  await expect(debug).toHaveCount(0);
  await expect(status(page)).not.toContainText('Debugging details on');
});

test('the controller drawing follows a press, a stick and a trigger', async ({ page }) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  const drawn = (selector: string) => page.locator(`.live-pad ${selector}`);
  await expect(drawn('[data-control="south"]')).not.toHaveClass(/pressed/);

  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, true));
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, false));
  await expect(drawn('[data-control="south"]')).not.toHaveClass(/pressed/);

  // The left stick pushed right: the knob moves right, and the gate ring lights.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 1));
  await expect(drawn('[data-stick="left"]')).toHaveClass(/moved/);
  await expect(drawn('[data-stick="left"]')).toHaveCSS('--x', '1');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0));
  await expect(drawn('[data-stick="left"]')).not.toHaveClass(/moved/);

  // LT half pulled: filled halfway, and pressed, being past the press point.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expect(drawn('[data-control="left_trigger"]')).toHaveCSS('--value', '0.5');
  await expect(drawn('[data-control="left_trigger"]')).toHaveClass(/pressed/);
});

// The built site's CSS, not the dev server's, is what broke once: a build for older browsers
// rewrote light-dark() so that every colour of the drawing came out invalid, and SVG drew it all
// black. So this checks real colours, in both schemes.
for (const colorScheme of ['light', 'dark'] as const) {
  test(`the controller drawing is drawn in its colours, in ${colorScheme} mode`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme });
    await fakeGamepads(page);
    await connectGamepad(page);
    const fill = (selector: string) =>
      page
        .locator(`.live-pad ${selector}`)
        .first()
        .evaluate((el) => getComputedStyle(el).fill);
    const black = 'rgb(0, 0, 0)';
    expect(await fill('.body')).not.toBe(black);
    expect(await fill('[data-control="south"] .cap')).not.toBe(black);
    expect(await fill('.body')).not.toBe(await fill('[data-control="south"] .cap'));
  });
}

test('a finger on a DualSense read by the engine moves on the drawn touchpad, trailing', async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  const finger = page.locator('.stage [data-finger="0"]');
  await expect(finger).toHaveAttribute('visibility', 'hidden');

  // The touchpad's box on the drawing, how much lower its top edge's ends are than its middle,
  // how much shorter its bottom edge is at each end, and how high its lower corners are; and
  // where the tip is drawn in it.
  const at = () =>
    finger
      .locator('circle')
      .evaluate((tip) => [Number(tip.getAttribute('cx')), Number(tip.getAttribute('cy'))]);
  const box = await page
    .locator('.stage [data-fingers]')
    .evaluate((g) =>
      ['x', 'y', 'width', 'height', 'crown', 'narrow', 'foot'].map((k) =>
        Number((g as SVGGElement).dataset[k] ?? 0)
      )
    );
  const touch = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) =>
        (window as unknown as Fakes).fakeEngine.extras(
          [4, x, y, -1, 0, 0],
          [0, 0, 0, 0, 8192, 0, 1],
          9,
          'full'
        ),
      [x, y]
    );

  // Whether the tip is on the drawn touchpad, and how far it is from a place on the drawing.
  const onPad = () =>
    finger.locator('circle').evaluate((tip) => {
      const cap = document.querySelector<SVGGeometryElement>(
        '.stage [data-control="touchpad"] .cap'
      )!;
      const point = new DOMPoint(Number(tip.getAttribute('cx')), Number(tip.getAttribute('cy')));
      return cap.isPointInFill(point);
    });
  const from = async ([x, y]: readonly number[]) => {
    const [cx, cy] = await at();
    return Math.hypot(cx - x, cy - y);
  };
  const [left, right, bottom] = [box[0], box[0] + box[2], box[1] + box[3]];
  const [narrow, foot] = [box[5], box[6]];

  // Top left, at the end of the top edge, which follows the body's, then the middle of the top
  // edge and across to the right: the tip follows, on the touchpad, inside its rounded corners,
  // and the trail runs through each.
  await touch(0, 0);
  await expect(finger).toHaveAttribute('visibility', 'visible');
  await expect.poll(() => from([left, box[1] + box[4]])).toBeLessThan(4);
  expect(await onPad()).toBe(true);
  await touch(960, 0);
  await expect.poll(async () => (await at())[1]).toBeCloseTo(box[1], 1);
  await touch(1919, 0);
  await expect.poll(() => from([right, box[1] + box[4]])).toBeLessThan(4);
  expect(await onPad()).toBe(true);

  // Down the left side, where the pad narrows, and into both lower corners, which are rounder:
  // still on the touchpad, near where the surface's edge and corners are.
  for (const [x, y, near] of [
    [0, 540, [left + narrow / 2, box[1] + (box[3] + box[4]) / 2]],
    [0, 886, [left + narrow, bottom - foot]],
    [0, 1079, [left + narrow, bottom]],
    [1919, 1079, [right - narrow, bottom]]
  ] as const) {
    await touch(x, y);
    await expect.poll(() => from(near), `${x}, ${y}`).toBeLessThan(10);
    expect(await onPad(), `${x}, ${y}`).toBe(true);
  }

  // Swiped back across, a frame at a time: the trail runs through where it just was.
  const points = await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    for (let x = 1900; x >= 0; x -= 380) {
      (window as unknown as Fakes).fakeEngine.extras(
        [4, x, 540, -1, 0, 0],
        [0, 0, 0, 0, 8192, 0, 1],
        9,
        'full'
      );
      await frame();
      await frame();
    }
    return document.querySelector('.stage [data-finger="0"] polyline')!.getAttribute('points')!;
  });
  expect(points.split(' ').length).toBeGreaterThan(2);
  // The second contact is not down, so its finger stays hidden; lifted, the first goes too.
  await expect(page.locator('.stage [data-finger="1"]')).toHaveAttribute('visibility', 'hidden');
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [-1, 0, 0, -1, 0, 0],
      [0, 0, 0, 0, 8192, 0, 1],
      9,
      'full'
    )
  );
  await expect(finger).toHaveAttribute('visibility', 'hidden');
});

test('the stage traces a stick round its edge, and meters a trigger beside it', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const circle = page.locator('[data-stick-circle="left"]');
  await expect(circle.locator('[data-edge]')).toHaveText('Rotate slowly along the edge');
  // A stick that has only read centre may not be reading at all, so it has no drift yet.
  await expect(circle.locator('[data-drift]')).toHaveText('—');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.circle());
  // Round a round gate at full travel: reached 100% all the way.
  await expect(circle.locator('[data-edge]')).toHaveText('100%–100%');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(3, 1000));
  await expect(circle.locator('[data-drift]')).toHaveText('0%');

  // The trigger's pull now, and the highest it reached.
  const meter = page.locator('[data-meter="left_trigger"]');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(128));
  await expect(meter.locator('.value')).toHaveText('50%');
  await expect(meter).toHaveClass(/on/);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(0));
  await expect(meter.locator('.value')).toHaveText('0%');
  await expect(meter).toHaveCSS('--high', /^0\.50/);
});

test("a stick's drift is measured once it is let go, as a number of its own", async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  // Pushed all the way, then let go to rest a little off centre.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([1300, -900, 0, 0, 0, 0]);
  await expect(page.locator('[data-stick-circle="left"] [data-drift]')).toHaveText('4.8%');

  // Pushed out through every point on the way, as a thumb pushes: the way out is not rest.
  for (const x of [2000, 4000, 6000, 8000, 12000, 20000, 32767]) await move([x, -900, 0, 0, 0, 0]);
  // Let go nearer centre, it keeps the furthest, in the Sticks tab too, where Rest is the latest.
  await move([300, 0, 0, 0, 0, 0]);
  await openTab(page, 'Sticks');
  const drift = page.locator('[data-stick-numbers="left"] [data-drift]');
  await expect(page.locator('[data-stick-numbers="left"] [data-rest]')).toHaveText('0.9% ±0%');
  await expect(drift).toHaveText('4.8%');
  await expect(page.locator('[data-stick-numbers="right"] [data-drift]')).toHaveText('—');

  // Reset traces measures it again, from where the stick rests now.
  await page.getByRole('button', { name: 'Reset traces' }).click();
  await expect(drift).toHaveText('0.9%');
});

test('a drift past 10% reads High in the Sticks tab, once two releases agree on it', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  await openTab(page, 'Sticks');
  const drift = page.locator('[data-stick-numbers="left"] [data-drift]');
  const high = page.locator('[data-stick-numbers="left"] [data-drift-high]');

  // One release far off centre is a figure, not yet a fault: it may have been a thumb.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([4000, -3000, 0, 0, 0, 0]);
  await expect(drift).toHaveText('15.3%');
  await expect(high).toHaveCount(0);

  // A second that rests near it agrees, and the drift reads High, in words.
  await move([0, 32767, 0, 0, 0, 0]);
  await move([4100, -3000, 0, 0, 0, 0]);
  await expect(drift).toHaveText('15.5%');
  await expect(high).toHaveText('High');
  // The stick circle on the stage keeps its figure alone.
  await expect(page.locator('[data-stick-circle="left"] [data-drift]')).toHaveText('15.5%');
});

test('Vibrate rumbles a pad the engine can, and warns before switching a Bluetooth Sony pad', async ({
  page,
  context
}) => {
  /** A declaration with the rumble its caps say. */
  const rumbling = (declaration: Record<string, unknown>, rumble: string) => ({
    ...declaration,
    caps: { ...(declaration.caps as Record<string, unknown>), rumble }
  });
  const vibrate = (on: Page) =>
    on.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' });
  const failed = (on: Page) => on.locator('#stage .pad-tools [role="status"]');
  const rumbles = (on: Page) => on.evaluate(() => (window as unknown as Fakes).fakeEngine.rumbles);
  const refuse = (on: Page, refused: boolean) =>
    on.evaluate((refused) => {
      (window as unknown as Fakes).fakeEngine.refuseRumbles = refused;
    }, refused);
  const NOT_TAKEN = 'The controller did not take the rumble. Try again, or reconnect it.';

  // An XInput pad the engine rumbles: the left motor alone, the strong one, then the right, the
  // weak one, then both, each at 0.8 for half a second, named beside Vibrate as it plays.
  await fakeEngine(page, rumbling(xinputDevice(), 'write'));
  await waitForEngine(page);
  const motors = (strong: number, weak: number) => ({
    type: 'rumble',
    req: expect.any(Number),
    id: 1,
    strong,
    weak,
    durationUs: 500000
  });
  // The drawing shows a motor in each grip while the test plays, the one playing lit.
  const shown = await watchVibration(page);
  await vibrate(page).click();
  await expect.poll(shown).toEqual(VIBRATION_TEST);
  expect(await rumbles(page)).toEqual([motors(52428, 0), motors(0, 52428), motors(52428, 52428)]);

  // A step the pad does not take ends the test, and is said beside Vibrate, until one takes.
  await refuse(page, true);
  await vibrate(page).click();
  await expect(failed(page)).toHaveText(NOT_TAKEN);
  await expect(failed(page)).toBeVisible();
  await expect(vibrate(page)).toHaveAccessibleDescription(NOT_TAKEN);
  expect(await rumbles(page)).toHaveLength(4);
  await refuse(page, false);
  await vibrate(page).click();
  await expect.poll(async () => (await rumbles(page)).length).toBe(7);
  await expect(failed(page)).toBeEmpty();
  await expect(vibrate(page)).not.toHaveAttribute('aria-describedby');

  // One whose engine cannot rumble it has no Vibrate, nor does its Controller tab list it.
  const plain = await context.newPage();
  await fakeEngine(plain, rumbling(xinputDevice(), 'none'));
  await waitForEngine(plain);
  await expect(plain.getByRole('button', { name: 'Layout', exact: true })).toBeVisible();
  await expect(vibrate(plain)).toHaveCount(0);
  await openTab(plain, 'Controller');
  await expect(plain.locator('article.controller dl').first()).toBeVisible();
  await expect(plain.locator('article.controller [data-feature="vibrate"]')).toHaveCount(0);

  // A Bluetooth DualSense in its reduced mode is switched by the rumble, so the motor test, which
  // Vibrate opens on the PlayStation stage, asks before it plays.
  const sony = await context.newPage();
  await fakeEngine(sony, rumbling(hidDevice(), 'after_switch'));
  await sony.goto('/');
  await expect(status(sony)).toHaveAttribute('data-engine', 'live');
  await vibrate(sony).click();
  await expect(vibrate(sony)).toHaveAttribute('aria-pressed', 'true');
  const play = sony.locator('[data-motor-card="left"] [data-play]');
  await play.click();
  // It names the pad, and says nothing of a browser's reading in the app, where none reads it.
  const warning = sony.getByRole('dialog', { name: /^Switch .*DualSense.* to its full report\?$/ });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('A game running now sees the change too.');
  await expect(warning).not.toContainText('browser');
  await warning.getByRole('button', { name: 'Cancel' }).click();
  await expect(warning).toBeHidden();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  expect(await rumbles(sony)).toEqual([]);
  // After it, the left motor alone at half strength, for a second at a time while Play is held,
  // and nothing once Play is pressed again.
  await play.click();
  await warning.getByRole('button', { name: 'Switch and vibrate' }).click();
  await expect(warning).toBeHidden();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await rumbles(sony))[0])
    .toMatchObject({ strong: 32768, weak: 0, durationUs: 1_000_000 });
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await rumbles(sony)).at(-1)).toMatchObject({ strong: 0, weak: 0 });
  // One it does not take is said once, under the cards, rather than beside Vibrate.
  await refuse(sony, true);
  await play.click();
  await warning.getByRole('button', { name: 'Switch and vibrate' }).click();
  await expect(sony.locator('#stage').getByText('The pad did not take the rumble.')).toHaveCount(1);
  await expect(failed(sony)).toBeEmpty();
});

test("the motor test plays a DualSense's frequencies through the engine over USB, up to 1000 Hz", async ({
  page
}) => {
  const declared = hidDevice();
  const caps = { ...(declared.caps as Record<string, unknown>), tones: 'write' };
  await fakeEngine(page, { ...declared, caps });
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  const tones = () => page.evaluate(() => (window as unknown as Fakes).fakeEngine.tones);
  await page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Vibrate', exact: true })
    .click();

  // Each card has a frequency beside its strength, from 160 Hz, as a Switch Pro Controller's
  // has, and nothing to say of why it would play none.
  const left = page.locator('[data-motor-card="left"]');
  await expect(left.locator('[data-frequency]')).toHaveText('160 Hz');
  await expect(page.locator('#stage [data-motor-hint]')).toHaveCount(0);

  // Play: the left actuator alone at half the most, held a second at a time; played again, it
  // stops.
  await left.locator('[data-play]').click();
  await expect
    .poll(async () => (await tones())[0])
    .toMatchObject({ type: 'tone', side: 'left', hz: 160, amplitude: 500, durationUs: 1_000_000 });
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await tones()).at(-1)).toMatchObject({ amplitude: 0 });

  // Its highest step is the last under 1000 Hz, where its actuators would fold a tone back.
  await left.getByRole('slider', { name: 'Frequency' }).focus();
  await page.keyboard.press('End');
  await expect(left.locator('[data-frequency]')).toHaveText('987 Hz');

  // Sweep climbs from the lowest to there, then asks whether the player felt it rise.
  const from = (await tones()).length;
  await left.locator('[data-sweep]').click();
  await expect(left.getByRole('button', { name: 'Yes', exact: true })).toBeVisible({
    timeout: 8000
  });
  const swept = (await tones()).slice(from).map((tone) => tone.hz as number);
  expect(swept[0]).toBe(41);
  expect(Math.max(...swept)).toBe(987);
});

test('a DualSense the engine plays no frequencies on says why: Quadraphonic over USB, the cable over Bluetooth', async ({
  page,
  context
}) => {
  const vibrate = (on: Page) =>
    on.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate', exact: true });
  // The sample's DualSense, over USB, which the engine found mixed in two channels: the cards play
  // strengths, and the row says how to set the pad's speakers.
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  await vibrate(page).click();
  await expect(page.locator('[data-motor-card="left"] [data-strength]')).toBeVisible();
  await expect(page.locator('[data-motor-card] [data-frequency]')).toHaveCount(0);
  const hint = page.locator('#stage [data-motor-hint]');
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveAttribute('data-motor-hint', 'quadraphonic');
  await expect(hint).toHaveText(/set the pad's speakers to Quadraphonic/);

  // On a phone, the motor panel says the same.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-motor-test-panel] [data-motor-hint]')).toHaveAttribute(
    'data-motor-hint',
    'quadraphonic'
  );

  // Over Bluetooth there is no audio, so its frequencies need its cable.
  const bluetooth = await context.newPage();
  await fakeEngine(bluetooth, { ...hidDevice(), bus: 'bluetooth' });
  await bluetooth.goto('/');
  await expect(status(bluetooth)).toHaveAttribute('data-engine', 'live');
  await vibrate(bluetooth).click();
  await expect(bluetooth.locator('#stage [data-motor-hint]')).toHaveAttribute(
    'data-motor-hint',
    'cable'
  );
  await expect(bluetooth.locator('#stage [data-motor-hint]')).toHaveText(
    "Frequencies need the pad's cable: over Bluetooth, it plays strengths alone."
  );
});

test("Xbox's stage plays each grip's motor and each trigger's through the engine, once it finds them", async ({
  page,
  context
}) => {
  const { waiting, bluetooth, found } = xboxDevices();
  const vibrate = (on: Page) =>
    on.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate', exact: true });
  const rumbles = (on: Page) => on.evaluate(() => (window as unknown as Fakes).fakeEngine.rumbles);
  // An Xbox Wireless Controller beside another, whose trigger motors the engine has not found yet.
  await fakeEngine(page, waiting);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  // Xbox's stage has no light panel, and Vibrate opens its motor test in the circles' place: a
  // card under each side, with the grip's motor and the trigger's, named by the pad's label.
  await expect(
    page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' })
  ).toHaveCount(0);
  await vibrate(page).click();
  await expect(vibrate(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(0);
  const left = page.locator('[data-motor-card="left"]');
  const right = page.locator('[data-motor-card="right"]');
  const grip = left.locator('[data-motor-part="grip"]');
  const trigger = left.locator('[data-motor-part="trigger"]');
  await expect(grip.getByRole('heading')).toHaveText('Grip');
  await expect(trigger.getByRole('heading')).toHaveText('LT');
  await expect(right.locator('[data-motor-part="trigger"]').getByRole('heading')).toHaveText('RT');
  // Until the engine finds them, the trigger motors wait for a press, and the grips play.
  await expect(trigger.locator('[data-no-triggers]')).toHaveText(
    "The app has not found these trigger motors yet: press any of this pad's buttons, so it can tell this pad from another Xbox pad."
  );
  await expect(trigger.locator('[data-play]')).toHaveCount(0);
  await grip.locator('[data-play]').click();
  await expect
    .poll(async () => (await rumbles(page))[0])
    .toEqual({
      type: 'rumble',
      req: expect.any(Number),
      id: 1,
      strong: 32768,
      weak: 0,
      durationUs: 1_000_000
    });

  // Found, its caps change under the same id, and the trigger's motor plays alone, the grips
  // resting, its motor drawn on its trigger.
  await page.evaluate(
    (caps) => (window as unknown as Fakes).fakeEngine.recap(caps),
    found.caps as Record<string, unknown>
  );
  await trigger.locator('[data-play]').click();
  await expect(trigger.locator('[data-play]')).toHaveAttribute('aria-pressed', 'true');
  await expect(grip.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await expect
    .poll(async () => (await rumbles(page)).at(-1))
    .toMatchObject({
      strong: 0,
      weak: 0,
      leftTrigger: 32768,
      rightTrigger: 0,
      durationUs: 1_000_000
    });
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-motors', 'left-trigger');
  await expect(page.locator('#stage [data-motor="left-trigger"]')).toBeVisible();
  // Played again, every motor stops at once, the triggers' among them.
  await trigger.locator('[data-play]').click();
  await expect.poll(async () => (await rumbles(page)).at(-1)).toMatchObject({ strong: 0, weak: 0 });
  expect((await rumbles(page)).at(-1)).not.toHaveProperty('leftTrigger');
  await expect(page.locator('#stage .pad-drawing')).not.toHaveAttribute('data-motors');

  // The right trigger's sweep climbs until a press of the pad, and keeps where it was felt.
  const sweep = right.locator('[data-motor-part="trigger"]');
  await sweep.locator('[data-sweep]').click();
  await expect(sweep.locator('[data-motor-test="sweep"]')).toContainText('Rising through');
  await expect.poll(async () => (await rumbles(page)).at(-1)).toMatchObject({ leftTrigger: 0 });
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.press(true));
  await expect(sweep.locator('[data-answer="sweep"]')).toHaveText(/^First felt at \d+%$/);

  // Over Bluetooth, Windows leaves the trigger motors still, so they say why, and the grips play.
  const remote = await context.newPage();
  await fakeEngine(remote, bluetooth);
  await remote.goto('/');
  await expect(status(remote)).toHaveAttribute('data-engine', 'live');
  await vibrate(remote).click();
  const far = remote.locator('[data-motor-card="right"]');
  await expect(far.locator('[data-no-triggers="bluetooth"]')).toHaveText(
    'Over Bluetooth, Windows leaves the trigger motors still: connect the pad by its cable to feel them.'
  );
  await expect(far.locator('[data-motor-part="grip"] [data-play]')).toBeVisible();
});

test('Light and Triggers on a DualSense the engine cannot set yet say so, the triggers once across the row', async ({
  page
}) => {
  // The sample declaration sets neither the lights nor the triggers.
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  const tool = (name: string) =>
    page.locator('#stage .pad-tools').getByRole('button', { name, exact: true });

  await tool('Light').click();
  await expect(tool('Light')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-light-panel] [data-panel-source]')).toHaveText(
    "PadBench can't set this pad's lights here."
  );
  await tool('Triggers').click();
  const note = page.locator('#stage section[data-trigger-note]');
  await expect(note).toHaveCount(1);
  await expect(note.locator('[data-panel-source]')).toHaveText(
    "PadBench can't set this pad's trigger effects here."
  );
  for (const name of ['L2', 'R2']) {
    await expect(page.getByRole('group', { name, exact: true })).toHaveCount(0);
  }
});

test('Light and Triggers set a DualSense the engine reads through the engine, and put back what they can', async ({
  page
}) => {
  const declared = hidDevice();
  const caps = { ...(declared.caps as Record<string, unknown>) };
  await fakeEngine(page, {
    ...declared,
    caps: { ...caps, light: 'write', players: 'write', triggers: 'write' }
  });
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  const writes = () => page.evaluate(() => (window as unknown as Fakes).fakeEngine.writes);
  const since = (from: number) => async () => (await writes()).slice(from);
  const tool = (name: string) =>
    page.locator('#stage .pad-tools').getByRole('button', { name, exact: true });
  const req = expect.any(Number);

  // The light bar, then the middle player light, each set alone, then the inner pair with it.
  await tool('Light').click();
  const panel = page.locator('[data-light-panel]');
  await panel.getByLabel('Light bar colour').fill('#ff0040');
  await expect.poll(writes).toEqual([{ type: 'light', req, id: 1, light: [255, 0, 64] }]);
  await panel.getByRole('button', { name: 'Middle player light' }).click();
  await expect.poll(since(1)).toEqual([{ type: 'light', req, id: 1, players: 4 }]);
  await expect(page.locator('#stage .live-pad [data-player="2"]')).toHaveClass(/\bon\b/);
  await panel.getByRole('button', { name: 'Inner player lights' }).click();
  await expect.poll(since(2)).toEqual([{ type: 'light', req, id: 1, players: 14 }]);
  await expect(page.locator('#stage .live-pad [data-player="1"]')).toHaveClass(/\bon\b/);
  // Closing the panel sends nothing: the pad keeps what was set, which it never said how it was
  // before.
  await tool('Light').click();
  await expect(page.locator('[data-light-panel]')).toHaveCount(0);
  await page.waitForTimeout(200);
  expect(await writes()).toHaveLength(3);

  // An effect on L2, then R2 the same as L2, one command, then both off as the test closes.
  await tool('Triggers').click();
  const l2 = page.getByRole('group', { name: 'L2', exact: true });
  const r2 = page.getByRole('group', { name: 'R2', exact: true });
  await l2.getByLabel('Effect').selectOption('feedback');
  const feedback = expect.stringMatching(/^21f803[0-9a-f]{16}$/);
  await expect
    .poll(since(3))
    .toEqual([{ type: 'trigger', req, id: 1, side: 'left', effect: feedback }]);
  await r2.getByLabel('Same as L2').check();
  await expect
    .poll(since(4))
    .toEqual([{ type: 'trigger', req, id: 1, side: 'both', effect: feedback }]);
  const [left, both] = (await writes()).slice(3);
  expect(both.effect).toBe(left.effect);
  await tool('Triggers').click();
  await expect
    .poll(since(5))
    .toEqual([{ type: 'trigger', req, id: 1, side: 'both', effect: '0500000000000000000000' }]);
});

test('a stick within its drift and wander of centre reads as at rest, on the stage, the drawing and the Sticks tab', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  const live = page.locator('[data-stick-circle="left"] [data-live]');
  await openTab(page, 'Sticks');

  // Pushed and let go, it rests a little off centre, and reads as at rest once its drift is known.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([1300, -900, 0, 0, 0, 0]);
  await expect(page.locator('[data-stick-circle="left"] [data-drift]')).toHaveText('4.8%');
  await expect(live).toHaveText('At rest');
  await expect(axisValue(page, 'leftx')).toHaveText('At rest');
  await expect(axisValue(page, 'lefty')).toHaveText('At rest');

  // Let go again further off centre, past where the drawing's stick would light as moved: its
  // drift grows to take it in, and the drawing keeps it unlit.
  const drawn = page.locator('.live-pad [data-stick="left"]');
  await move([0, 32767, 0, 0, 0, 0]);
  await expect(drawn).toHaveClass(/moved/);
  await move([4000, -3000, 0, 0, 0, 0]);
  await expect(page.locator('[data-stick-circle="left"] [data-drift]')).toHaveText('15.3%');
  await expect(axisValue(page, 'leftx')).toHaveText('At rest');
  await expect(drawn).not.toHaveClass(/moved/);

  // Pushed past where it reads as at rest, it reads its values again, and lights.
  await move([8000, 0, 0, 0, 0, 0]);
  await expect(axisValue(page, 'leftx')).toHaveText('24.4% (8000)');
  await expect(axisValue(page, 'lefty')).toHaveText('0% (0)');
  await expect(live).toHaveText('x 24.4% y 0%');
  await expect(drawn).toHaveClass(/moved/);
  // The right stick has only read centre, so it has no drift to rest within.
  await expect(axisValue(page, 'rightx')).toHaveText('0% (0)');
});

test("the readout's numbers change at most ten times a second, while the dot follows the stick", async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Sticks');
  await expect(axisValue(page, 'leftx')).toHaveText('0% (0)');

  // The stick moves every frame for a second, as a drifting one does, and the page counts how
  // often the readout's number, the stick circle's and the dot change.
  const counts = await page.evaluate(async () => {
    const count = (selector: string, options: MutationObserverInit) => {
      const counted = { n: 0 };
      const observer = new MutationObserver((records) => (counted.n += records.length));
      observer.observe(document.querySelector(selector)!, options);
      return { counted, observer };
    };
    const text = { characterData: true, childList: true, subtree: true };
    const watched = [
      count('[data-axis="leftx"] .value', text),
      count('[data-stick-circle="left"] [data-live]', text),
      count('.readout [data-stick="left"] .across', { attributeFilter: ['style'] })
    ];
    const start = performance.now();
    for (let k = 0; performance.now() - start < 1000; k++) {
      (window as unknown as Fakes).fakePad.tilt(0, 0.3 + (k % 50) / 100);
      await new Promise((done) => requestAnimationFrame(done));
    }
    return watched.map(({ counted, observer }) => {
      counted.n += observer.takeRecords().length;
      observer.disconnect();
      return counted.n;
    });
  });
  const [value, circle, dot] = counts;
  expect(value).toBeGreaterThan(0);
  expect(value).toBeLessThanOrEqual(11);
  expect(circle).toBeLessThanOrEqual(11);
  expect(dot).toBeGreaterThan(value);
});

test('the drawing keeps its size and place while the readouts around it change', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const frame = page.locator('.stage .frame');
  const box = async () => {
    const { x, y, width, height } = (await frame.boundingBox())!;
    return [x, y, width, height].map(Math.round);
  };
  const before = await box();

  // The stick circles' readouts, the tiles' text and the meters all change, and nothing moves.
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.circle());
  await expect(page.locator('[data-stick-circle="left"] [data-edge]')).toHaveText('100%–100%');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.bounce());
  await expect(page.locator('[data-tile="buttons"] [data-chatter]')).toHaveText('Chatter: A');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(255));
  await expect(page.locator('[data-meter="left_trigger"] .value')).toHaveText('100%');
  expect(await box()).toEqual(before);
});

test('the Buttons tile counts the controls seen and names any that chattered, which the grid marks', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const tile = page.locator('[data-tile="buttons"]');
  const chatter = tile.locator('[data-chatter]');
  await expect(tile).toContainText(/0 of \d+/);
  await expect(chatter).toHaveText('No chatter');

  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.bounce());
  await expect(tile).toContainText(/1 of \d+/);
  await expect(chatter).toHaveText('Chatter: A');
  await expect(chatter).toHaveClass(/\bbad\b/);

  // The tile opens the Controller tab at the buttons, where A is ringed, its bounce in words.
  await tile.getByRole('button', { name: 'Buttons' }).click();
  await expect(page.getByRole('tab', { name: 'Controller' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const south = page.locator('ul.buttons li[data-control="south"]');
  await expect(south.locator('[data-presses]')).toHaveText('2');
  await expect(south.locator('.bounces')).toHaveText('1 bounce');
  await expect(page.locator('ul.buttons li.chattered')).toHaveCount(1);
  // Held 40 ms, then 37 ms: the shortest, read every millisecond, to a tenth.
  await expect(south.locator('[data-shortest]')).toHaveText('37 ms');
  // One not pressed yet shows a dash, which a screen reader hears as not seen, and no shortest
  // press; a trigger has none either.
  const east = page.locator('ul.buttons li[data-control="east"]');
  await expect(east.locator('[data-presses] [aria-hidden="true"]')).toHaveText('—');
  await expect(east.locator('[data-presses]')).toContainText('Not seen');
  await expect(east.locator('[data-shortest]')).toHaveText('');
  await expect(
    page.locator('ul.buttons li[data-control="left_trigger"] [data-shortest]')
  ).toHaveText('');

  // The line under the grid names A, and opens the Timing tab at its list of bounces.
  const line = page.locator('#details [data-chatter]');
  await expect(line).toContainText('Chatter on A.');
  await line.getByRole('button', { name: 'Every bounce, in Timing' }).click();
  await expect(page.getByRole('tab', { name: 'Timing' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#chatter')).toBeInViewport();
  await expect(page.locator('#chatter li')).toHaveCount(1);
  await expect(page.locator('#chatter li')).toContainText('A released for 3 ms');
  await page.locator('#chatter').getByRole('button', { name: 'Reset counts' }).click();
  await expect(chatter).toHaveText('No chatter');
});

test('through the Gamepad API, chatter is not counted, and the Timing tab says where it can be', async ({
  page,
  context
}) => {
  // Read once a frame, a bounce falls between readings, so there is no figure, not even 0, and
  // the Buttons tile leaves WebHID to the tiles beside it.
  await fakeGamepads(page);
  await connectGamepad(page);
  const tile = page.locator('[data-tile="buttons"]');
  await expect(tile.locator('[data-chatter]')).toHaveText('Chatter not measurable here');
  await expect(tile.getByRole('button', { name: 'Use WebHID' })).toHaveCount(0);
  // The Controller tab's buttons say nothing of chatter. Its note says a press between two of the
  // page's readings is missed, and the Timing tab says why chatter is not counted.
  await openTab(page, 'Controller');
  await expect(page.locator('ul.buttons li[data-control="south"]')).toBeVisible();
  await expect(page.locator('ul.buttons .bounces')).toHaveCount(0);
  await expect(page.locator('#details [data-chatter]')).toHaveCount(0);
  await expect(page.locator('#details .note')).toContainText('one reading per screen refresh');
  await openTab(page, 'Timing');
  await expect(page.locator('#chatter')).toContainText("chatter isn't counted here");
  await expect(page.locator('#chatter').getByRole('button', { name: 'Reset counts' })).toHaveCount(
    0
  );

  // An Xbox pad, which WebHID cannot read, is not measurable here in every browser.
  const xbox = await context.newPage();
  await fakeGamepads(xbox, XBOX_360);
  await connectGamepad(xbox);
  await expect(xbox.locator('[data-tile="buttons"] [data-chatter]')).toHaveText(
    'Chatter not measurable here'
  );
});

test('the SOCD check reads a board that cleans a pair to neither, and play that reports both', async ({
  page
}) => {
  // A GP2040-CE board in XInput mode looks like an Xbox pad, so the check is reached from a line
  // of what is known. The test is the board: set to Neutral, it reports neither of a pair held
  // together.
  await fakeEngine(page);
  await waitForEngine(page);
  const ids = (xinputDevice().buttons as { id: string }[]).map((button) => button.id);
  const set = (id: string, down: boolean) =>
    page.evaluate(([index, down]) => (window as unknown as Fakes).fakeEngine.button(index, down), [
      ids.indexOf(id),
      down
    ] as [number, boolean]);
  const step = page.locator('[data-socd-step]');
  const attack = async () => {
    const before = await step.textContent();
    await set('south', true);
    await set('south', false);
    await expect(step).not.toHaveText(before!);
  };

  await openTab(page, 'Controller');
  await expect(page.locator('#socd')).toHaveCount(0);
  await expect(page.locator('[data-socd-summary]')).toHaveText(
    'Left + right: Not checked · Up + down: Not checked'
  );
  // What the live region holds, each time it changes: a screen reader says a change, never what
  // a region already held when it was added.
  await page.evaluate(() => {
    const held: string[] = [];
    (window as unknown as { held: string[] }).held = held;
    new MutationObserver(() => {
      const text = document.querySelector('#socd [aria-live]')?.textContent;
      if (text !== undefined && text !== null && held.at(-1) !== text) held.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const held = () => page.evaluate(() => (window as unknown as { held: string[] }).held);
  await page
    .getByRole('region', { name: 'Opposite directions (SOCD)' })
    .getByRole('button', { name: 'Check', exact: true })
    .click();
  await expect(step).toContainText('Hold left, add right');
  // The line turns into the check's block. Focus comes to the check, and its first step is said:
  // the region comes empty, then holds it.
  await expect(page.getByRole('heading', { name: 'Opposite directions (SOCD)' })).toBeFocused();
  const live = page.locator('#socd [aria-live="polite"]');
  await expect(live).toContainText('Step 1 of 8 Hold left, add right');
  expect((await held()).slice(0, 2)).toEqual(['', expect.stringContaining('Step 1 of 8')]);

  // The check stops when its tab is left, and when the panel is hidden, and the one button keeps
  // focus as it turns.
  await openTab(page, 'Timing');
  await openTab(page, 'Controller');
  await expect(step).toHaveCount(0);
  const toggle = page.locator('#socd button');
  await toggle.click();
  await expect(toggle).toHaveText('Stop checking');
  const panel = page.getByRole('button', { name: 'Details panel' });
  await panel.click();
  await panel.click();
  await expect(step).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveText('Stop checking');
  await expect(toggle).toBeFocused();

  // A marker before left was reported alone does not count, and saying so again is said again.
  await set('south', true);
  await set('south', false);
  await expect(page.locator('[data-socd-retry]')).toContainText(
    'The pad did not report left pressed on its own before right.'
  );
  await expect(live).toContainText('The pad did not report left');
  await page.evaluate(() => ((window as unknown as { held: string[] }).held.length = 0));
  await set('south', true);
  await set('south', false);
  await expect.poll(held).toEqual(['', expect.stringContaining('The pad did not report left')]);
  // Left, then right added: neither, as the board cleans it.
  await set('dpad_left', true);
  await set('dpad_left', false);
  await attack();
  await expect(step).toContainText('Let go of left, keep right held');
  await set('dpad_right', true);
  await attack();
  await set('dpad_right', false);
  await attack();
  await set('dpad_left', true);
  await attack();
  await expect(step).toContainText('Let go of everything, hold up, add down');
  await set('dpad_left', false);
  await set('dpad_up', true);
  await set('dpad_up', false);
  await attack();
  await set('dpad_down', true);
  await attack();
  await set('dpad_down', false);
  await attack();
  await set('dpad_up', true);
  await set('south', true);
  await set('south', false);

  const results = page.locator('#socd');
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText('Neutral: neither');
  await expect(results.locator('[data-socd="vertical"]')).toHaveText('Neutral: neither');
  await expect(results).toContainText('neither is what a game here receives too');
  await expect(toggle).toHaveText('Check again');
  await expect(toggle).toBeFocused();
  await expect(live).toHaveText(
    'Checked. Left + right: Neutral: neither. Up + down: Neutral: neither.'
  );

  // Switched to Off by a hotkey, a dash reports both: what the board does now.
  await set('dpad_up', false);
  await set('dpad_left', true);
  await set('dpad_right', true);
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText(
    'Both reported while you played (1)'
  );
  await expect(results.locator('[data-socd="vertical"]')).toHaveText('Neutral: neither');
  // The block stays once the check was started, in place of the line it turned from.
  await openTab(page, 'Timing');
  await openTab(page, 'Controller');
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText(
    'Both reported while you played (1)'
  );
  await expect(page.locator('[data-socd-summary]')).toHaveCount(0);
});

test('the Motion tile tilts with a DualSense read by the engine, and says why it cannot elsewhere', async ({
  page,
  context
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  const tile = page.locator('[data-tile="motion"]');
  await expect(tile).toContainText('Pitch');
  // Laid flat, gravity straight down its y, from where the capture held it: gravity pulls the
  // tilt back true within a second or two of lying still. Its gyroscope drifts a little.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [-1, 0, 0, -1, 0, 0],
      [0, 0, 0, 0, 8192, 0, 1],
      9,
      'full'
    )
  );
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.lie([8, -16, 4, 0, 8192, 0, 12_001], 3)
  );
  await expect(tile).toContainText(/Pitch\s*0\.0°\s*Roll\s*0\.0°/);
  const inked = (selector: string) =>
    page.evaluate((selector) => {
      const canvas = document.querySelector<HTMLCanvasElement>(selector);
      if (!canvas || canvas.width === 0) return 0;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) count++;
      return count;
    }, selector);
  // The pad alone, drawn inside the tile at every width, its angles for screen readers only.
  const angles = tile.locator('.angles');
  const pad = tile.locator('[data-pad3d]');
  for (const width of [1366, 1280, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    const [inside, box] = await Promise.all([tile.boundingBox(), pad.boundingBox()]);
    expect(box!.x + box!.width).toBeLessThanOrEqual(inside!.x + inside!.width);
    await expect.poll(() => inked('[data-tile="motion"] [data-pad3d]')).toBeGreaterThan(200);
    expect((await angles.boundingBox())!.width).toBeLessThanOrEqual(1);
  }
  await expect(angles).toContainText(/Pitch\s*0\.0°/);

  // A larger 3D pad in the Motion tab, drawn too, and the gyroscope's drift, measured while the
  // pad lay still: 8, -16 and 4 raw units.
  await tile.getByRole('button', { name: 'Motion' }).click();
  await expect.poll(() => inked('#details-tab [data-pad3d]')).toBeGreaterThan(2000);
  await expect(page.locator('[data-gyro-drift]')).toHaveText(
    'At rest it reads X 0.49, Y -0.98, Z 0.24 °/s: its drift, which the turning pad leaves out.'
  );

  // What the sensors read: the traces draw, and the gyroscope's range grows as the pad turns fast.
  const traces = page.locator('[data-motion-traces]');
  await expect(traces.locator('[data-gyro-range]')).toHaveText('±90');
  await expect(traces.locator('[data-accel-range]')).toHaveText('±2');
  await expect.poll(() => inked('[data-motion-traces] canvas')).toBeGreaterThan(50);
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [-1, 0, 0, -1, 0, 0],
      [0, 20000, 0, 0, 8192, 0, 1],
      9,
      'full'
    )
  );
  await expect(traces.locator('[data-gyro-range]')).not.toHaveText('±90');

  // Through the Gamepad API, a pad's sensors go unread: where the browser has WebHID, the tiles
  // offer WebHID instead; elsewhere they say so. An Xbox pad has none.
  const browser = await context.newPage();
  await fakeGamepads(browser);
  await connectGamepad(browser);
  if (await browser.evaluate(() => 'hid' in navigator)) {
    for (const tile of ['motion', 'rate']) {
      await expect(
        browser.locator(`[data-tile="${tile}"]`).getByRole('button', { name: 'Use WebHID' })
      ).toBeVisible();
    }
  } else {
    await expect(browser.locator('[data-tile="motion"]')).toContainText('Not readable here');
    await expect(browser.locator('[data-tile="rate"]')).toContainText('Not measurable here');
  }
  const xbox = await context.newPage();
  await fakeGamepads(xbox, XBOX_360);
  await connectGamepad(xbox);
  await expect(xbox.locator('[data-tile="motion"]')).toContainText(
    'This pad has no motion sensors'
  );
});

test('the motion test marks each command performed, beside the input history @games', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.locator('.live-pad')).toBeVisible();

  /** Plays steps of presses and releases on the pad, each read on a frame of its own and stamped
   * two frames at 60 a second after the last, however slowly the page draws behind the dialog. */
  const play = (steps: [index: number, down: boolean][][]) =>
    page.evaluate(async (steps) => {
      const pad = (window as unknown as Fakes).fakePad;
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const start = performance.now();
      for (const [k, step] of steps.entries()) {
        for (const [index, down] of step) pad.press(index, down, start + (k * 2000) / 60);
        await frame();
        await frame();
      }
    }, steps);
  /** 2, 3, 6 on the d-pad, then the button at `attack`: a quarter-circle forward. */
  const quarter = (attack: number): [number, boolean][][] => [
    [[13, true]],
    [[15, true]],
    [[13, false]],
    [
      [15, false],
      [attack, true]
    ],
    [[attack, false]]
  ];
  const SQUARE = 2;
  const CROSS = 0;

  // Nothing watches for motions until the test is open.
  await play(quarter(SQUARE));
  await expect(page.getByRole('button', { name: /Motions/ })).toHaveCount(0);

  const open = async () => {
    await page.getByRole('button', { name: 'Tests', exact: true }).click();
    await page.getByRole('button', { name: 'Fighting-game motions' }).click();
  };
  await open();
  const dialog = page.getByRole('dialog', { name: 'Motion test' });
  await expect(dialog).toContainText('0 of 12 performed');
  await expect(dialog).toContainText('through the Gamepad API');
  const row = (motion: string) => dialog.locator(`li[data-motion="${motion}"]`);
  await expect(row('236')).toContainText('Not yet');
  // The pad's punches and kicks, by its own labels.
  await expect(dialog.locator('.legend')).toContainText('□');
  await expect(dialog.locator('.legend')).toContainText('✕');

  // Each input goes into the history as it comes, newest at the top.
  const history = dialog.locator('ol.history li');
  await play([[[13, true]]]);
  await expect(history.first()).toHaveAttribute('data-direction', '2');
  await play([[[13, false]]]);
  await expect(history.first()).toHaveAttribute('data-direction', '5');

  // A quarter-circle and Square is 236P; with Cross, 236K.
  await play(quarter(SQUARE));
  await expect(row('236')).toHaveAttribute('data-performed', 'true');
  await expect(row('236')).toContainText('Performed');
  await expect(row('236')).toContainText('236P');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
  await expect(dialog.getByRole('status')).toContainText(
    'Performed 2 3 6 P, Quarter-circle forward'
  );
  await expect(dialog).toContainText('1 of 12 performed');
  await play(quarter(CROSS));
  await expect(row('236')).toContainText('236K');

  // Facing left, the same inputs are a quarter-circle back.
  await dialog.getByRole('button', { name: 'Facing left' }).click();
  await play(quarter(SQUARE));
  await expect(row('214')).toContainText('214P');
  await expect(dialog).toContainText('2 of 12 performed');

  // Closed, the test watches nothing, and what was performed stays for the pad.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await play(quarter(SQUARE));
  await open();
  await expect(dialog).toContainText('2 of 12 performed');

  // Facing left is remembered in this browser; what was performed is not.
  await page.reload();
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await open();
  await expect(dialog.getByRole('button', { name: 'Facing left' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(dialog).toContainText('0 of 12 performed');
});

test("the shoot 'em up test flies the plane with the d-pad or either stick, whichever moved last @games", async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.locator('.live-pad')).toBeVisible();
  const act = (kind: 'press' | 'tilt', index: number, value: number, frames = 2) =>
    page.evaluate(
      async ([kind, index, value, frames]) => {
        const pad = (window as unknown as Fakes).fakePad;
        if (kind === 'press') pad.press(index as number, value === 1);
        else pad.tilt(index as number, value as number);
        for (let i = 0; i < (frames as number); i++) {
          await new Promise((done) => requestAnimationFrame(done));
        }
      },
      [kind, index, value, frames] as const
    );

  await page.getByRole('button', { name: 'Tests', exact: true }).click();
  await page.getByRole('button', { name: "Shoot 'em up: dodging bullets" }).click();
  const dialog = page.getByRole('dialog', { name: "Shoot 'em up test" });
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  const plane = dialog.locator('[data-plane]');
  const planeAt = async () => {
    const [x, y] = ((await plane.getAttribute('transform')) ?? '').match(/[\d.]+/g)!.map(Number);
    return { x, y };
  };
  await expect(plane).toBeVisible();
  await expect(dialog).toContainText('Move to begin');
  await expect(reading('steering')).toHaveText('Not yet');
  await expect(reading('diagonals')).toHaveText('0 of 4');

  // Up and left on the d-pad together: a diagonal, and the plane flies up and to the left.
  const start = await planeAt();
  await act('press', 12, 1, 0);
  await act('press', 14, 1, 10);
  await act('press', 12, 0, 0);
  await act('press', 14, 0);
  await expect(reading('steering')).toHaveText('D-pad');
  await expect(reading('diagonals')).toHaveText('1 of 4');
  await expect(dialog.locator('[data-reading="diagonals"] .about')).toContainText('↗ ↙ ↘');
  await expect(dialog).not.toContainText('Move to begin');
  const moved = await planeAt();
  expect(moved.x).toBeLessThan(start.x);
  expect(moved.y).toBeLessThan(start.y);

  // The left stick pushed takes over, and then the right.
  await act('tilt', 0, 1);
  await expect(reading('steering')).toHaveText('Left stick');
  await act('tilt', 0, 0);
  await act('tilt', 2, 1);
  await expect(reading('steering')).toHaveText('Right stick');
  await act('tilt', 2, 0);
  await expect(reading('angles')).toHaveText('Left 1 of 72 · right 1 of 72');
  await expect(reading('dead-zone')).toContainText('Left');
  await expect(dialog).toContainText(
    'a quick roll across a diagonal can fall between two readings'
  );
});

test("the Timing tab asks the engine for a pad's full stream, and shows the time between reports", async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  const asked = () => page.evaluate(() => (window as unknown as Fakes).fakeEngine.asked);
  await openTab(page, 'Timing');
  // While the tab is open, the engine sends a row for every report.
  await expect.poll(asked).toEqual(['full']);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(200, 4000));
  const spread = page.locator('[data-timing-spread]');
  await expect(spread).toContainText(/Median interval\s*4 ms/);
  await expect(spread.locator('[data-jitter]')).toHaveText('0 ms');
  await expect(
    page.getByRole('img', { name: /histogram of the latest \d+ intervals/ })
  ).toBeVisible();

  // Another tab gives the thinned stream back.
  await openTab(page, 'Controller');
  await expect.poll(asked).toEqual(['full', 'thinned']);
});
