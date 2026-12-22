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
  /** How many times the page has read the pads, by `navigator.getGamepads()`. */
  reads: number;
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
  /** Sends `count` rows of the pad at rest, or held where `values` say, `stepUs` apart, in one
   * batch. */
  still(count: number, stepUs: number, values?: number[]): void;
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
  /** Declares another pad at rest, its axes centred, under the next id from 2, as the engine
   * does when one is plugged in, and gives its id. */
  plug(declaration: Record<string, unknown>): number;
  /** Presses or lets go of the button at `index` of the pad with that id, now. */
  buttonOf(id: number, index: number, down: boolean): void;
  /** Sends steps of button changes in one batch, each step `stepUs` after the last from now, as
   * the engine passes on at once whatever a player did since its last batch. */
  play(steps: [index: number, down: boolean][][], stepUs: number): void;
  /** Sends a raw input report every 4 ms from now on, in hexadecimal, as a DualSense over USB
   * does, until another is given. */
  repeat(id: number, data: string): void;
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

/** The engine's declarations of Switch Pro Controllers, from the samples: a genuine pad, `1`, its
 * sticks declared with the calibration its handshake read, and a copy, `2`, its memory blank, so
 * its sticks are declared with the default range, assumed. */
function switchPro(id: 1 | 2): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/switch-pro.jsonl', import.meta.url);
  return readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === id);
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

/** The Steam Controller's device line from shared/protocol/messages/steam.jsonl, as the engine
 * declares it, with its touch sensors touched as `capsense` says. */
function steamDevice(capsense: number): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/steam.jsonl', import.meta.url);
  const device = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
  return { ...device, state: { ...device.state, capsense } };
}

/** Waits until the page has polled the Gamepad API again, so a check that nothing changed
 * checks the new value rather than passing before it was read. */
async function afterPoll(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}

/** Checks a control's tile in the Buttons card says it is held, or that it is not, to the eye and
 * to screen readers. */
async function expectPressed(page: Page, control: string, pressed: boolean): Promise<void> {
  const tile = page.locator(`#stage ul.buttons li[data-control="${control}"]`);
  await expect(tile).toHaveAttribute('data-pressed', String(pressed));
  const said = tile.locator('[data-said]');
  if (pressed) await expect(said).toHaveText(/, pressed\b/);
  else await expect(said).not.toHaveText(/, pressed\b/);
}

/** The labels of the controls the Buttons card's tiles show as not pressed yet, in the screen's
 * order. */
function notYet(on: Page) {
  return on.locator('#stage ul.buttons li[data-seen="false"] .control-label');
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
        value: () => {
          (window as unknown as Fakes).fakePad.reads++;
          return [...slots];
        }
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
        },
        reads: 0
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
    /** The pads plugged in after the first, by id, with how many changes each has made. */
    const others = new Map<number, number>();
    /** The report repeat sends, and what sends it. */
    let repeating: ReturnType<typeof setInterval> | undefined;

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
      still(count, stepUs, values = axes) {
        // A pad at rest, or held, a row every stepUs from now on, after any row sent before.
        const now = Math.max(engineNow(), lastRow + 1);
        lastRow = now + (count - 1) * stepUs;
        const rows = Array.from({ length: count }, (_, i) => [now + i * stepUs, ...values]);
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
      plug(declaration) {
        const id = others.size + 2;
        others.set(id, 0);
        const centred = (declaration.axes as { center: number }[]).map((axis) => axis.center);
        const state = { ...(declaration.state as object), held: [], axes: centred };
        send({ ...declaration, id, t: engineNow(), n: 0, stream: 'thinned', state });
        return id;
      },
      buttonOf(id, index, down) {
        const n = id === 1 ? changes++ : others.get(id)!;
        if (id !== 1) others.set(id, n + 1);
        send({ type: 'batch', id, n, b: [[engineNow(), index, down ? 1 : 0]], a: [] });
      },
      play(steps, stepUs) {
        const start = engineNow();
        const b = steps.flatMap((step, k) =>
          step.map(([index, down]) => [start + k * stepUs, index, down ? 1 : 0])
        );
        send({ type: 'batch', id: 1, n: changes, b, a: [] });
        changes += b.length;
      },
      repeat(id, data) {
        clearInterval(repeating);
        const sent = () => {
          const r = [{ t: engineNow(), id, data }];
          send({ type: 'batch', id: 1, n: changes, b: [], a: [], r });
        };
        sent();
        repeating = setInterval(sent, 4);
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

/** A stick's figure in the Sticks card: its drift, edge or average error. */
function figure(page: Page, side: 'left' | 'right', name: string) {
  return page.locator(`#stage [data-tile="sticks"] [data-figure="${name}"][data-side="${side}"]`);
}

/** The line under a stick's circle in the Sticks card: its X and Y, shown while it is moved. */
function stickAt(page: Page, side: 'left' | 'right') {
  const line = page.locator(`#stage [data-tile="sticks"] [data-reading="${side}"]`);
  return {
    line,
    values: line.locator('[data-values]'),
    x: line.locator('[data-x]'),
    y: line.locator('[data-y]')
  };
}

/** A stick's drift in the Sticks card, without the High after it. */
function drift(page: Page, side: 'left' | 'right') {
  return figure(page, side, 'drift').locator('[data-drift]');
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

test('a page waiting for a pad looks for one ten times a second, and reads one every frame', async ({
  page
}) => {
  // Once it has measured its frames, a page with no pad looks for one by a timer, asking the browser
  // for no frames, and a pad's event has it read every frame from then on (docs/plan.md, Reading
  // the Gamepad API).
  await fakeGamepads(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  /** How many times the page reads the pads in a second. */
  const reads = () =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          const fake = (window as unknown as Fakes).fakePad;
          const from = fake.reads;
          setTimeout(() => done(fake.reads - from), 1000);
        })
    );
  await expect.poll(reads, { timeout: 15_000 }).toBeLessThanOrEqual(12);
  const waiting = await reads();
  expect(waiting).toBeGreaterThan(0);

  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  expect(await reads()).toBeGreaterThan(2 * waiting);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, true));
  await expectPressed(page, 'south', true);
});

test('a trigger pulled through the Gamepad API shows as pressed', async ({ page }) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  const lt = page.locator('#stage ul.buttons li[data-control="left_trigger"]');
  await expectPressed(page, 'left_trigger', false);

  // Between the release and press points, from rest: not yet pressed.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.12));
  await afterPoll(page);
  await expectPressed(page, 'left_trigger', false);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expectPressed(page, 'left_trigger', true);
  // A Sony pad, by its vendor id, so its trigger is L2 on its card; where it sits in the report
  // shows only in the Raw tab.
  await expect(lt.locator('.name')).toHaveText('L2');
  await expect(lt.locator('.raw')).toHaveCount(0);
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
    'While this tab was hidden, the browser passed on no controller input for 1 second'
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
  const lt = page.locator('#stage ul.buttons li[data-control="left_trigger"]');
  await expectPressed(page, 'left_trigger', false);

  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(200));
  await expectPressed(page, 'left_trigger', true);
  await expect(lt.locator('.name')).toHaveText('LT');
  await expect(lt.locator('.raw')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(0));
  await expectPressed(page, 'left_trigger', false);
});

test('an XInput pad read through the engine shows its rate as state changes', async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  // The Polling rate card asks for a stick to be rotated, since XInput counts only state changes,
  // and a moving stick changes in every report.
  const tile = page.locator('[data-tile="rate"]');
  await expect(tile).toContainText('Counting…');
  // What it is says so too, under the connection, and that the engine reads it.
  await openTab(page, 'Controller');
  const card = page.locator('article.controller');
  const rate = card.locator('[data-rate]');
  await expect(
    card.locator('dt', { has: page.getByText('State changes', { exact: true }) })
  ).toBeVisible();
  await expect(rate).toHaveText('Counting…');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.rate(212, 'state_changes'));
  await expect(rate).toHaveText('212 a second');
  await expect(tile).toContainText('212 Hz');
  await expect(tile).toContainText('Highest 212 Hz');
  await expect(tile).toContainText('Rotate a stick to measure');
  await expect(card.locator('[data-source="engine"]')).toHaveText('the PadBench engine');
  // Its sticks' range is XInput's own, so nothing says whose calibration it is.
  await expect(card.locator('[data-calibration]')).toHaveCount(0);
  // The engine's pads are not WebHID's to stop, and XInput passes on no raw reports.
  await expect(card.getByRole('button', { name: 'Forget' })).toHaveCount(0);
  await openTab(page, 'Raw');
  await expect(card.getByText('Raw reports')).toHaveCount(0);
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
  await expect(
    card.locator('dt', { has: page.getByText('Report rate', { exact: true }) })
  ).toBeVisible();
  await expect(card.locator('[data-rate]')).toHaveText('Counting…');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.rate(250, 'reports'));
  await expect(card.locator('[data-rate]')).toHaveText('250 Hz');
  await expect(page.locator('[data-tile="rate"]')).toContainText('250 Hz');

  // The raw report view, in its Raw tab, fed by the reports the engine passes on.
  await openTab(page, 'Raw');
  await card.getByText('Raw reports').click();
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.report(1, 'ab' + '00'.repeat(62))
  );
  const table = card.locator('.raw-reports table');
  await expect(table.locator('caption')).toHaveText('Report 0x01: 63 bytes');
  await expect(table.locator('td').first()).toHaveText('ab');
  await openTab(page, 'Controller');
  await expect(card.locator('[data-source="engine"]')).toHaveText('the PadBench engine');
  await expect(card.getByRole('button', { name: 'Forget' })).toHaveCount(0);
});

test("the Raw tab counts an engine pad's samples and turns its thinning off", async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  await openTab(page, 'Raw');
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
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Raw');
  await expect(page.getByText('What the source reported')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('Samples received')).toHaveCount(0);
  // Nor any touchpad, motion or battery, which the Gamepad API never gives.
  for (const extra of ['touch', 'motion', 'battery']) {
    await expect(page.locator(`[data-${extra}]`)).toHaveText('Not read through this source');
  }
});

test("an engine Steam Controller's touch sensors light its drawing and are named in its Raw tab", async ({
  page
}) => {
  // Its left stick's top and its left grip touched, as its device line says.
  await fakeEngine(page, steamDevice(0b0101));
  await page.goto('/');
  const sensor = (id: string) => page.locator(`#stage .live-pad [data-capsense="${id}"]`);
  await expect(sensor('left_stick')).toHaveClass(/touched/);
  await expect(sensor('left_grip')).toHaveClass(/touched/);
  await expect(sensor('right_stick')).not.toHaveClass(/touched/);
  await expect(sensor('right_grip')).not.toHaveClass(/touched/);
  await openTab(page, 'Raw');
  await expect(page.locator('article.controller [data-capsense] .sensor')).toHaveText([
    'Left stick',
    'Left grip'
  ]);
});

test("the Raw tab shows an engine DualSense's touchpad, motion and battery", async ({ page }) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await openTab(page, 'Raw');
  const card = page.locator('article.controller');
  // The state the sample gives, from the USB capture's pad at rest: no finger down, lying still
  // near 1 g, and the battery full, at 10 of 10 whatever its level bits say.
  await expect(card.locator('[data-touch]')).toHaveText('No finger');
  await expect(card.locator('[data-motion]')).toHaveText('Uncalibrated, so values are approximate');
  await expect(card.locator('[data-motion-gyro] dd')).toHaveText(['-0.2', '-2.6', '-2.3']);
  await expect(card.locator('[data-motion-accel] dd')).toHaveText(['0.10', '0.87', '-0.46']);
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
  await expect(card.locator('[data-motion-gyro] dd')).toHaveText(['100.0', '0.0', '0.0']);
  await expect(card.locator('[data-motion-accel] dd')).toHaveText(['0.00', '0.00', '-1.00']);
  await expect(card.locator('[data-battery]')).toHaveText('Level 7 of 10, charging');
});

test('an Xbox pad lists the same controls in the same order from both sources', async ({
  page,
  context
}) => {
  // Before any press, the Buttons card lists every one as not pressed yet, in the screen's order.
  await fakeGamepads(page, XBOX_360);
  await connectGamepad(page);
  await expect(notYet(page)).toHaveText(XBOX_LABELS);

  // The app's page beside it, with the engine's declaration of the same pad.
  const app = await context.newPage();
  await fakeEngine(app);
  await waitForEngine(app);
  await expect(notYet(app)).toHaveText(XBOX_LABELS);
});

test('a Sony pad is labelled as a PlayStation pad, in its list, its readout and its drawing', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(notYet(page).first()).toHaveText('✕');
  await expect(notYet(page).nth(4)).toHaveText('L1');
  // Its trigger meters are named so for screen readers, and its readout in the Raw tab, where
  // where it sits in the report shows in the live view alone.
  await expect(page.getByRole('meter', { name: 'R2' })).toBeAttached();
  await openTab(page, 'Raw');
  await expect(page.locator('[data-axis="right_trigger"] .label')).toHaveText('R2');
  await expect(page.locator('[data-axis="right_trigger"] .raw')).toHaveCount(0);
  // PlayStation's pad has a touchpad; Xbox's does not.
  await expect(page.locator('.pad-drawing [data-control="touchpad"]')).toHaveCount(1);
});

test('a stick moved through the Gamepad API shows how far, with its raw values, and up is up', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  // Where each axis sits in the report shows in the Raw tab, beside its name.
  await openTab(page, 'Raw');
  const leftx = page.locator('[data-raw-axes] [data-control="leftx"]');
  await expect(leftx.locator('.name')).toHaveText('Left stick X');
  await expect(leftx.locator('[data-raw]')).toHaveText('A0');
  await expect(page.locator('[data-raw-axes] [data-control="lefty"] [data-raw]')).toHaveText('A1');
  const south = page.locator('[data-raw-buttons] [data-control="south"]');
  await expect(south.locator('[data-raw]')).toHaveText('B0');
  // A trigger sits in its button's value, from 0 to 1.
  await expect(page.locator('[data-raw-axes] [data-control="left_trigger"] [data-raw]')).toHaveText(
    'B6'
  );
  // Each axis as read, in the same tab.
  const left = page.locator('.readout [data-stick="left"]');
  await expect(left.locator('figcaption')).toHaveText('Left stick');
  await expect(left.locator('.raw')).toHaveCount(0);
  await expect(axisValue(page, 'leftx')).toHaveText('0% (0)');
  await expect(axisValue(page, 'lefty')).toHaveText('0% (0)');

  // The Gamepad API's up is negative: the percentage counts up as positive, as it does for the
  // same pad read through the engine, and so does Y under the stick's circle in the Sticks card.
  const leftAt = stickAt(page, 'left');
  await expect(leftAt.values).toBeHidden();
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(1, -1));
  await expect(axisValue(page, 'lefty')).toHaveText('100% (-1)');
  await expect(leftAt.values).toBeVisible();
  await expect(leftAt.x).toHaveText('0.00');
  await expect(leftAt.y).toHaveText('+1.00');

  // Right, by the float the API gives, shown raw to four places.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0.123456789));
  await expect(axisValue(page, 'leftx')).toHaveText('12.3% (0.1235)');
  await expect(leftAt.x).toHaveText('+0.12');

  // The other stick has not moved.
  await expect(axisValue(page, 'rightx')).toHaveText('0% (0)');
  await expect(stickAt(page, 'right').values).toBeHidden();

  // A trigger's raw value is its button's, from 0 to 1.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expect(axisValue(page, 'left_trigger')).toHaveText('50% (0.5)');

  // Nothing in the readout is a live region, so a moving stick is not read out every frame.
  await expect(page.locator('.readout [aria-live]')).toHaveCount(0);
});

test('the Raw tab says the lowest and highest each axis reached, as the trigger meters do', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Raw');
  const range = page.locator('[data-axis="leftx"] .range');
  // Nothing before the axis has moved.
  await expect(range).toBeHidden();

  // Left to half its travel, then right to three quarters.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, -0.5));
  await afterPoll(page);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0.75));
  await expect(range).toHaveText('Lowest -50%, highest 75%');

  // A trigger's lowest and highest, here and in words on its meter beside it on the stage, for
  // screen readers, which the drawing says nothing to.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.6));
  await afterPoll(page);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0));
  await expect(page.locator('[data-axis="left_trigger"] .range')).toHaveText(
    'Lowest 0%, highest 60%'
  );
  const meter = page.getByRole('meter', { name: 'L2' });
  await expect(meter).toHaveAttribute('aria-valuetext', '0%, lowest 0%, highest 60%');
  await expect(meter).toHaveAttribute('aria-valuenow', '0');

  // Reset, in the Sticks card, forgets them, to be measured again.
  await page
    .locator('#stage [data-tile="sticks"]')
    .getByRole('button', { name: 'Reset', exact: true })
    .click();
  await expect(range).toBeHidden();
  await expect(meter).toHaveAttribute('aria-valuetext', '0%');
});

test('an axis row from the engine shows how far, with its raw integers, and up is up', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  // Where each axis sits in XInput's state, in the Raw tab, beside its name.
  await openTab(page, 'Raw');
  const raw = (id: string) => page.locator(`[data-raw-axes] [data-control="${id}"] [data-raw]`);
  await expect(raw('leftx')).toHaveText('sThumbLX');
  await expect(raw('lefty')).toHaveText('sThumbLY');
  await expect(page.locator('[data-raw-axes] [data-control="left_trigger"] .name')).toHaveText(
    'LT'
  );
  await expect(raw('left_trigger')).toHaveText('bLeftTrigger');
  await expect(page.locator('[data-axis="left_trigger"] .label')).toHaveText('LT');

  // XInput's up is positive, which the engine declares inverted: the percentage reads as it does
  // for the same pad in the browser, up as positive, and so does Y in the Sticks card.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.move([-12000, 32767, 0, 0, 128, 0])
  );
  await expect(axisValue(page, 'leftx')).toHaveText('-36.6% (-12000)');
  await expect(axisValue(page, 'lefty')).toHaveText('100% (32767)');
  await expect(axisValue(page, 'left_trigger')).toHaveText('50.2% (128)');
  await expect(axisValue(page, 'right_trigger')).toHaveText('0% (0)');
  await expect(stickAt(page, 'left').x).toHaveText('-0.37');
  await expect(stickAt(page, 'left').y).toHaveText('+1.00');
  await expect(stickAt(page, 'right').values).toBeHidden();
});

test('a stick pushed all the way does not make the page scroll sideways', async ({ page }) => {
  // A narrow window with large text, as on a phone, puts the Sticks card's values by the edge.
  await page.setViewportSize({ width: 320, height: 800 });
  await fakeGamepads(page);
  await connectGamepad(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
  const overflow = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
  const rightAt = stickAt(page, 'right');
  await expect(figure(page, 'right', 'edge')).toHaveText('Rotate slowly');
  await expect(rightAt.values).toBeHidden();
  const atRest = await overflow();

  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, -1));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(2, -1));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(3, -1));
  await expect(rightAt.x).toHaveText('-1.00');
  await expect(rightAt.y).toHaveText('+1.00');
  await expect(rightAt.values).toBeVisible();
  expect(await overflow()).toBe(atRest);
});

test('a pad the browser cannot map names its axes for what they are', async ({ page }) => {
  // In Chrome on Windows, as the tests' browser presents itself, which numbers a pad's axes by
  // usage: its first two, X and Y, are its left stick, as the guess takes them, and the rest stay
  // numbered.
  await fakeGamepads(page, 'Generic USB Joystick', { mapping: '', axes: 3 });
  await connectGamepad(page);
  await openTab(page, 'Raw');

  const group = page.getByRole('group', { name: 'Axes of Generic USB Joystick' });
  await expect(group).toBeVisible();
  await expect(group.locator('[data-stick]')).toHaveCount(1);
  // Each numbered axis joins the readout once it moves, as a browser lists slots a pad never
  // moves; until then it is named on one line.
  const still = group.locator('[data-still-axes]');
  await expect(still).toHaveText('Not moved yet: A2');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(2, -0.5));
  await expect(axisValue(page, 'axis2')).toHaveText('-50% (-0.5)');
  await expect(still).toHaveCount(0);
});

test('A B X Y Y B A on the pad shows the debugging details, and again hides them', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  // The Raw tab is there for every pad; the debugging details are the status bar's chip, with
  // Open recording, there only once the sequence shows it.
  await expect(page.getByRole('tab', { name: 'Raw' })).toBeVisible();
  const debug = page.getByRole('contentinfo').getByText('Debugging details on');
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
  await expect(
    page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' })
  ).toBeVisible();

  // Remembered in this browser: a reload keeps them shown.
  await page.reload();
  await connectGamepad(page);
  await expect(debug).toBeVisible();

  await sequence();
  await expect(debug).toHaveCount(0);

  // The footer's button hides them too.
  await sequence();
  await expect(debug).toBeVisible();
  await page
    .getByRole('contentinfo')
    .getByRole('button', { name: 'Turn off the debugging details' })
    .click();
  await expect(debug).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).not.toContainText('Debugging details on');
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
  await expect(drawn('[data-stick="left"] .knob')).toHaveCSS('--x', '1');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0));
  await expect(drawn('[data-stick="left"]')).not.toHaveClass(/moved/);

  // LT half pulled: filled halfway, and pressed, being past the press point.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.pull(6, 0.5));
  await expect(drawn('[data-control="left_trigger"] .rise')).toHaveCSS('--value', '0.5');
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
  // still on the touchpad, near where the surface's edge and corners are, within half a lower
  // corner's size, as far as its curve lies in from the corner's point.
  for (const [x, y, near] of [
    [0, 540, [left + narrow / 2, box[1] + (box[3] + box[4]) / 2]],
    [0, 886, [left + narrow, bottom - foot]],
    [0, 1079, [left + narrow, bottom]],
    [1919, 1079, [right - narrow, bottom]]
  ] as const) {
    await touch(x, y);
    await expect.poll(() => from(near), `${x}, ${y}`).toBeLessThan(foot / 2);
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

test('the Sticks card traces a stick round its edge, and the stage meters a trigger beside it', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  await expect(page.locator('#stage [data-stick-circle="left"]')).toBeVisible();
  await expect(figure(page, 'left', 'edge')).toHaveText('Rotate slowly');
  await expect(figure(page, 'left', 'error')).toHaveText('—');
  // A stick that has only read centre may not be reading at all, so it has no drift yet.
  await expect(drift(page, 'left')).toHaveText('—');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.circle());
  // Round a round gate at full travel: reached 100% all the way, 0% off it on average.
  await expect(figure(page, 'left', 'edge')).toHaveText('100%–100%');
  await expect(figure(page, 'left', 'error')).toHaveText('0%');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(3, 1000));
  await expect(drift(page, 'left')).toHaveText('0%');

  // The trigger's pull now, and the highest it reached.
  const meter = page.locator('[data-meter="left_trigger"]');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(128));
  await expect(meter.locator('.value')).toHaveText('50%');
  await expect(meter).toHaveClass(/on/);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(0));
  await expect(meter.locator('.value')).toHaveText('0%');
  await expect(meter.locator('.high')).toHaveCSS('--high', /^0\.50/);
});

test("a stick's drift is measured once it is let go, as a number of its own", async ({ page }) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  // Held where it is for a second, in rows sent at once, so a release there counts now.
  const hold = (values: number[]) =>
    page.evaluate(
      (values) => (window as unknown as Fakes).fakeEngine.still(101, 10_000, values),
      values
    );
  // Pushed all the way, then let go to rest a little off centre.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([1300, -900, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('4.8%');

  // Pushed out through every point on the way, as a thumb pushes: the way out is not rest.
  for (const x of [2000, 4000, 6000, 8000, 12000, 20000, 32767]) await move([x, -900, 0, 0, 0, 0]);
  // Let go nearer centre, it keeps the furthest.
  await move([300, 0, 0, 0, 0, 0]);
  await hold([300, 0, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('4.8%');
  await expect(drift(page, 'right')).toHaveText('—');
  // A third release leaves the furthest out, as one onto a resting thumb may have been, and the
  // drift is the second furthest: so the release before was measured where it rested, and nothing
  // on the way out was.
  await move([0, 32767, 0, 0, 0, 0]);
  await move([600, 0, 0, 0, 0, 0]);
  await hold([600, 0, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('1.8%');

  // Reset measures it again, from where the stick rests now, let go nearer centre once more.
  await move([0, 32767, 0, 0, 0, 0]);
  await move([300, 0, 0, 0, 0, 0]);
  await hold([300, 0, 0, 0, 0, 0]);
  await page
    .locator('#stage [data-tile="sticks"]')
    .getByRole('button', { name: 'Reset', exact: true })
    .click();
  await expect(drift(page, 'left')).toHaveText('0.9%');
});

test('a drift past 10% reads High in the Sticks card, once two releases agree on it', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  const high = figure(page, 'left', 'drift').locator('[data-drift-high]');

  // One release far off centre is a figure, not yet a fault: it may have been a thumb.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([4000, -3000, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('15.3%');
  await expect(high).toBeHidden();

  // A second that rests near it agrees, and the drift reads High, in words.
  await move([0, 32767, 0, 0, 0, 0]);
  await move([4100, -3000, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('15.5%');
  await expect(high).toBeVisible();
  await expect(high).toHaveText('High');
});

test('a stick declared with a range the engine assumed reads as an estimate, its drift never High', async ({
  page
}) => {
  await fakeEngine(page, switchPro(2));
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  // The card measures the moves it is there for, so they wait for it.
  await expect(page.locator('#stage [data-tile="sticks"]')).toBeVisible();
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  const high = figure(page, 'left', 'drift').locator('[data-drift-high]');

  // Two releases that agree, some 15% off the default centre, each after a push past 30%: as
  // measured, the drift would read High, but its centre is assumed, so it is an estimate.
  await move([3481, 2048, 2048, 2048, 0, 0]);
  await move([2220, 1919, 2048, 2048, 0, 0]);
  await move([2048, 3481, 2048, 2048, 0, 0]);
  await move([2230, 1919, 2048, 2048, 0, 0]);
  await expect(drift(page, 'left')).toHaveText(/^≈1\d(\.\d)?%$/);
  await expect(high).toBeHidden();
  await expect(page.locator('#stage [data-tile="sticks"] [data-sticks-note]')).toHaveText(
    '≈ Estimates: PadBench read no calibration from this pad. If it was set up before PadBench ' +
      'opened it, unplug it and plug it back in.'
  );
  // And the Controller tab says its calibration was not read.
  await openTab(page, 'Controller');
  await expect(page.locator('article.controller [data-calibration]')).toHaveText(
    "None read, so the sticks' figures are estimates"
  );
});

test('the Controller tab says a stick the engine read the calibration of is measured against it', async ({
  page
}) => {
  await fakeEngine(page, switchPro(1));
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  await openTab(page, 'Controller');
  await expect(page.locator('article.controller [data-calibration]')).toHaveText(
    'Read from the pad'
  );
  await expect(page.locator('#stage [data-tile="sticks"] [data-sticks-note]')).toHaveCount(0);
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
  const play = sony.locator('[data-motor-test] [data-motor-row="left"] [data-play]');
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
  // One it does not take is said once, in the card, rather than beside Vibrate.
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

  // The card has a frequency beside its strength, from 160 Hz, as a Switch Pro Controller's
  // has, and nothing to say of why it would play none.
  const card = page.locator('[data-motor-test]');
  const left = card.locator('[data-motor-row="left"]');
  await expect(card.locator('[data-frequency]')).toHaveText('160 Hz');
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
  await card.getByRole('slider', { name: 'Frequency' }).focus();
  await page.keyboard.press('End');
  await expect(card.locator('[data-frequency]')).toHaveText('987 Hz');

  // Sweep climbs from the lowest to there, its button showing the frequency reached, then the
  // frequency goes back where it was.
  const from = (await tones()).length;
  const sweep = left.locator('[data-sweep]');
  await sweep.click();
  await expect(sweep).toHaveAttribute('aria-pressed', 'true');
  await expect(sweep).toHaveText(/^\d+ Hz$/);
  await expect(sweep).toHaveText('Sweep', { timeout: 8000 });
  await expect(card.locator('[data-frequency]')).toHaveText('987 Hz');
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
  // The sample's DualSense, over USB, which the engine found mixed in two channels: the card plays
  // strengths, and says how to set the pad's speakers.
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  await vibrate(page).click();
  await expect(page.locator('[data-motor-test] [data-strength]')).toBeVisible();
  await expect(page.locator('[data-motor-test] [data-frequency]')).toHaveCount(0);
  const hint = page.locator('#stage [data-motor-hint]');
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveAttribute('data-motor-hint', 'quadraphonic');
  await expect(hint).toHaveText(/set the pad's speakers to Quadraphonic/);

  // In a narrow window, the card says the same.
  await page.setViewportSize({ width: 400, height: 844 });
  await expect(page.locator('[data-motor-test] [data-motor-hint]')).toHaveAttribute(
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
  // Xbox's stage has no light card, and Vibrate opens its motor test's card among the cards, the
  // stick circles staying in the Sticks card: a row for each grip's motor and each trigger's, the
  // triggers named by the pad's labels.
  await expect(
    page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' })
  ).toHaveCount(0);
  await vibrate(page).click();
  await expect(vibrate(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  const card = page.locator('[data-motor-test]');
  const grip = card.getByRole('group', { name: 'Left grip', exact: true });
  const trigger = card.getByRole('group', { name: 'LT', exact: true });
  await expect(grip).toBeVisible();
  await expect(card.getByRole('group', { name: 'Right grip', exact: true })).toBeVisible();
  // Until the engine finds them, the trigger motors wait for a press, said once in their rows'
  // place, and the grips play.
  await expect(card.locator('[data-no-triggers]')).toHaveText(
    "The app has not found these trigger motors yet: press any of this pad's buttons, so it can tell this pad from another Xbox pad."
  );
  await expect(trigger).toHaveCount(0);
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

  // The right trigger's sweep climbs its strength, its button showing how far, and pressed
  // again, it stops.
  const sweep = card.getByRole('group', { name: 'RT', exact: true }).locator('[data-sweep]');
  await sweep.click();
  await expect(sweep).toHaveText(/^\d+%$/);
  await expect.poll(async () => (await rumbles(page)).at(-1)).toMatchObject({ leftTrigger: 0 });
  await sweep.click();
  await expect(sweep).toHaveText('Sweep');
  await expect.poll(async () => (await rumbles(page)).at(-1)).toMatchObject({ strong: 0, weak: 0 });

  // Over Bluetooth, Windows leaves the trigger motors still, so they say why, and the grips play.
  const remote = await context.newPage();
  await fakeEngine(remote, bluetooth);
  await remote.goto('/');
  await expect(status(remote)).toHaveAttribute('data-engine', 'live');
  await vibrate(remote).click();
  const far = remote.locator('[data-motor-test]');
  await expect(far.locator('[data-no-triggers="bluetooth"]')).toHaveText(
    'Over Bluetooth, Windows leaves the trigger motors still: connect the pad by its cable to feel them.'
  );
  await expect(far.locator('[data-motor-row="right"] [data-play]')).toBeVisible();
});

test('Light and Triggers on a DualSense the engine cannot set yet say so, each once in its card', async ({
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
  const note = page.locator('#stage [data-trigger-card] [data-panel-source]');
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText("PadBench can't set this pad's trigger effects here.");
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

test('a stick within its drift and wander of centre reads as at rest, in the Sticks card, the drawing and the Raw tab', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const move = (values: number[]) =>
    page.evaluate((values) => (window as unknown as Fakes).fakeEngine.move(values), values);
  const leftAt = stickAt(page, 'left');
  await openTab(page, 'Raw');

  // Pushed and let go, it rests a little off centre, and reads as at rest once its drift is known.
  await move([32767, 0, 0, 0, 0, 0]);
  await move([1300, -900, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('4.8%');
  await expect(leftAt.values).toBeHidden();
  await expect(leftAt.line).toMatchAriaSnapshot('- text: Left stick At rest');
  await expect(axisValue(page, 'leftx')).toHaveText('At rest');
  await expect(axisValue(page, 'lefty')).toHaveText('At rest');

  // Let go again further off centre, past where the drawing's stick would light as moved: its
  // drift grows to take it in, the drawing keeps it unlit, and the Sticks card its values hidden.
  const drawn = page.locator('.live-pad [data-stick="left"]');
  await move([0, 32767, 0, 0, 0, 0]);
  await expect(drawn).toHaveClass(/moved/);
  await move([4000, -3000, 0, 0, 0, 0]);
  await expect(drift(page, 'left')).toHaveText('15.3%');
  await expect(axisValue(page, 'leftx')).toHaveText('At rest');
  await expect(drawn).not.toHaveClass(/moved/);
  await expect(leftAt.values).toBeHidden();

  // Pushed past where it reads as at rest, it reads its values again, and lights.
  await move([8000, 0, 0, 0, 0, 0]);
  await expect(axisValue(page, 'leftx')).toHaveText('24.4% (8000)');
  await expect(axisValue(page, 'lefty')).toHaveText('0% (0)');
  await expect(leftAt.values).toBeVisible();
  await expect(leftAt.x).toHaveText('+0.24');
  await expect(leftAt.y).toHaveText('0.00');
  await expect(leftAt.line).toMatchAriaSnapshot('- text: Left stick X +0.24 Y 0.00');
  await expect(drawn).toHaveClass(/moved/);
  // The right stick has only read centre, so it has no drift to rest within.
  await expect(axisValue(page, 'rightx')).toHaveText('0% (0)');
});

test("the readouts' numbers change at most ten times a second, while the drawing follows the stick", async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await openTab(page, 'Raw');
  await expect(axisValue(page, 'leftx')).toHaveText('0% (0)');

  // The stick moves every frame for a second, as a drifting one does, and the page counts how
  // often the Raw tab's number, the Sticks card's and the drawn stick change.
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
      count('#stage [data-reading="left"] [data-x]', text),
      count('.live-pad [data-stick="left"] .knob', { attributeFilter: ['style'] })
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
  const [value, card, drawn] = counts;
  expect(value).toBeGreaterThan(0);
  expect(value).toBeLessThanOrEqual(11);
  expect(card).toBeLessThanOrEqual(11);
  expect(drawn).toBeGreaterThan(value);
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

  // The Sticks card's figures, the cards' text and the meters all change, and nothing moves.
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.circle());
  await expect(figure(page, 'left', 'edge')).toHaveText('100%–100%');
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.bounce());
  await expect(page.locator('[data-tile="buttons"] li.chattered')).toHaveCount(1);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(255));
  await expect(page.locator('[data-meter="left_trigger"] .value')).toHaveText('100%');
  expect(await box()).toEqual(before);
});

/** The scale the stage stands the cards at: 1 at their full size. */
async function cardScale(page: Page): Promise<number> {
  const scale = await page
    .locator('#stage')
    .evaluate((stage) => getComputedStyle(stage).getPropertyValue('--scale'));
  return Number(scale) || 1;
}

/** The drawing's box and each of a pad's cards', on the stage. */
async function cardBoxes(page: Page) {
  const tiles = ['sticks', 'buttons', 'rate', 'motion'] as const;
  const [frame, ...cards] = await Promise.all([
    page.locator('.stage .frame').boundingBox(),
    ...tiles.map((tile) => page.locator(`#stage [data-tile="${tile}"]`).boundingBox())
  ]);
  const [sticks, buttons, rate, motion] = cards.map((card) => card!);
  return { frame: frame!, sticks, buttons, rate, motion };
}

test('where the stage is too short for the cards at its foot, they stand together beside the drawing, in its middle', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
  const { frame, sticks, buttons, rate, motion } = await cardBoxes(page);
  // At the drawing's end, from its top: Sticks, its circles over its figures, Buttons and Polling
  // rate, one under another with only the gap between them; and Motion right under the drawing,
  // as wide as it with its meters, level with Polling rate and as tall, the drawing as tall as
  // Sticks over Buttons, so the two rows line up.
  expect(sticks.x).toBeGreaterThanOrEqual(frame.x + frame.width - 1);
  expect(Math.abs(sticks.y - frame.y)).toBeLessThanOrEqual(1);
  for (const [above, below] of [
    [sticks, buttons],
    [buttons, rate]
  ]) {
    expect(Math.abs(below.x - above.x)).toBeLessThanOrEqual(1);
    expect(Math.round(below.y - above.y - above.height)).toBe(10);
  }
  expect(Math.round(motion.y - frame.y - frame.height)).toBe(10);
  expect(motion.x).toBeLessThanOrEqual(frame.x + 1);
  expect(motion.x + motion.width).toBeGreaterThanOrEqual(frame.x + frame.width - 1);
  expect(Math.abs(motion.y - rate.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(motion.height - rate.height)).toBeLessThanOrEqual(1);
  const card = page.locator('#stage [data-tile="sticks"]');
  const figures = (await card.locator('.figures').boundingBox())!;
  const circles = await Promise.all(
    (await card.locator('.stick-circle').all()).map((circle) => circle.boundingBox())
  );
  expect(circles).toHaveLength(2);
  for (const circle of circles) {
    expect(circle!.y + circle!.height).toBeLessThanOrEqual(figures.y + 1);
  }

  // While the light card shows, in Motion's place under the drawing, Polling rate and Motion step
  // aside, and the drawing keeps its size; with the trigger test's card too, that takes Motion's
  // place and the light card Polling rate's. Closing them brings the two back.
  const tools = page.locator('#stage .pad-tools');
  const at = async (selector: string) => (await page.locator(selector).boundingBox())!;
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
  await tools.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('[data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="rate"]')).toHaveCount(0);
  await expect(page.locator('#stage [data-tile="motion"]')).toHaveCount(0);
  expect(near(await at('[data-light-panel]'), motion)).toBe(true);
  expect(await page.locator('.stage .frame').boundingBox()).toEqual(frame);
  await tools.getByRole('button', { name: 'Triggers' }).click();
  await expect(page.locator('[data-trigger-card]')).toBeVisible();
  expect(near(await at('[data-trigger-card]'), motion)).toBe(true);
  expect(near(await at('[data-light-panel]'), rate)).toBe(true);
  expect(await page.locator('.stage .frame').boundingBox()).toEqual(frame);
  await tools.getByRole('button', { name: 'Triggers' }).click();
  await tools.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();

  // Where the stage is wider than the drawing and the column need, but still too short for the
  // cards at its foot, the two stand together in its middle rather than at its ends.
  await page.setViewportSize({ width: 1680, height: 800 });
  await expect
    .poll(async () => {
      const boxes = await cardBoxes(page);
      const stage = (await page.locator('#stage').boundingBox())!;
      const start = boxes.motion.x - stage.x;
      const end = stage.x + stage.width - (boxes.rate.x + boxes.rate.width);
      return Math.round(Math.abs(start - end));
    })
    .toBeLessThanOrEqual(2);
  const wider = await cardBoxes(page);
  expect(wider.sticks.x - (wider.motion.x + wider.motion.width)).toBeLessThanOrEqual(15);
});

test('where the stage is tall enough, the cards stand at its foot, in one row where they fit, or else two to a row', async ({
  page
}) => {
  await page.setViewportSize({ width: 1910, height: 1314 });
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
  // In one row under the drawing, each card a little under 19rem where the row needs it.
  const row = await cardBoxes(page);
  const cards = [row.sticks, row.buttons, row.rate, row.motion];
  for (const card of cards) {
    expect(Math.abs(card.y - row.sticks.y)).toBeLessThanOrEqual(1);
    expect(card.y).toBeGreaterThanOrEqual(row.frame.y + row.frame.height);
  }
  expect(Math.round(row.sticks.width)).toBeGreaterThanOrEqual(288);

  // Narrower but as tall, two to a row: Sticks beside Buttons, and Polling rate beside Motion under
  // them, all under the drawing.
  await page.setViewportSize({ width: 1300, height: 1300 });
  await expect
    .poll(async () => {
      const { sticks, rate } = await cardBoxes(page);
      return Math.round(rate.y - sticks.y);
    })
    .toBeGreaterThan(0);
  const pairs = await cardBoxes(page);
  expect(Math.abs(pairs.buttons.y - pairs.sticks.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(pairs.motion.y - pairs.rate.y)).toBeLessThanOrEqual(1);
  expect(pairs.sticks.y).toBeGreaterThanOrEqual(pairs.frame.y + pairs.frame.height);

  // Where the stage has room for them all, as this tall one has, nothing steps aside while a
  // panel's card shows: it stands first, right under the drawing, across both columns, Sticks and
  // Buttons under it and Polling rate and Motion under them, the gaps as the cards are scaled,
  // which keep their scale, and the drawing grows smaller for it.
  const scale = await cardScale(page);
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('[data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="rate"]')).toBeVisible();
  const at = async (selector: string) => (await page.locator(selector).boundingBox())!;
  await expect.poll(async () => (await at('[data-light-panel]')).y < pairs.sticks.y).toBe(true);
  const opened = await cardBoxes(page);
  let light = await at('[data-light-panel]');
  expect(light.y).toBeGreaterThanOrEqual(opened.frame.y + opened.frame.height);
  expect(Math.abs(light.x - opened.sticks.x)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(light.x + light.width - (opened.buttons.x + opened.buttons.width))
  ).toBeLessThanOrEqual(1);
  expect(opened.sticks.y - light.y - light.height).toBeCloseTo(10 * scale, 0);
  expect(Math.abs(opened.buttons.y - opened.sticks.y)).toBeLessThanOrEqual(1);
  expect(opened.rate.y).toBeGreaterThanOrEqual(opened.sticks.y + opened.sticks.height);
  expect(Math.abs(opened.motion.y - opened.rate.y)).toBeLessThanOrEqual(1);
  expect(await cardScale(page)).toBe(scale);
  expect(opened.frame.height).toBeLessThan(pairs.frame.height);

  // In one row, it stands in a row of its own over the four, in their middle.
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' }).click();
  await page.setViewportSize({ width: 1910, height: 1314 });
  await expect(page.locator('#stage')).toHaveClass(/\blined\b/);
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('[data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
  await expect
    .poll(async () => {
      const [card, under] = [
        await at('[data-light-panel]'),
        await at('#stage [data-tile="sticks"]')
      ];
      return card.y + card.height <= under.y;
    })
    .toBe(true);
  const lined = await cardBoxes(page);
  light = await at('[data-light-panel]');
  expect(light.y + light.height).toBeLessThanOrEqual(lined.sticks.y);
  const middle = (lined.sticks.x + lined.motion.x + lined.motion.width) / 2;
  expect(Math.abs(light.x + light.width / 2 - middle)).toBeLessThanOrEqual(2);

  // Where the stage has no room for that row, as a small one two to a row has not, Polling rate
  // and Motion step aside, and the card stands first, across both columns, over Sticks and
  // Buttons.
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' }).click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('#stage')).toHaveClass(/\bpaired\b/);
  await page.waitForTimeout(300);
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('[data-light-panel]')).toBeVisible();
  await expect(page.locator('#stage [data-tile="motion"]')).toHaveCount(0);
  await expect(page.locator('#stage [data-tile="rate"]')).toHaveCount(0);
  light = await at('[data-light-panel]');
  const sticks = await at('#stage [data-tile="sticks"]');
  expect(light.y + light.height).toBeLessThanOrEqual(sticks.y);
  expect(Math.abs(light.x - sticks.x)).toBeLessThanOrEqual(1);
});

test('on a very wide stage, the cards stand in one row under the drawing, all within 100rem', async ({
  page
}) => {
  await page.setViewportSize({ width: 2560, height: 1300 });
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
  const tiles = ['sticks', 'buttons', 'rate', 'motion'].map((tile) =>
    page.locator(`#stage [data-tile="${tile}"]`).boundingBox()
  );
  const [drawing, head, ...cards] = await Promise.all([
    page.locator('.stage .live-pad').boundingBox(),
    page.locator('#stage > .head').boundingBox(),
    ...tiles
  ]);
  // Sticks, Buttons, Polling rate and Motion, in that order, side by side and one height, under the
  // drawing, their row in the middle under it.
  for (const [before, card] of cards.slice(0, -1).map((card, i) => [card!, cards[i + 1]!])) {
    expect(Math.abs(card.y - before.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(card.height - before.height)).toBeLessThanOrEqual(1);
    expect(card.x).toBeGreaterThanOrEqual(before.x + before.width);
  }
  expect(cards[0]!.y).toBeGreaterThanOrEqual(drawing!.y + drawing!.height);
  const first = cards[0]!;
  const last = cards.at(-1)!;
  const middle = (first.x + last.x + last.width) / 2;
  expect(Math.abs(middle - (drawing!.x + drawing!.width / 2))).toBeLessThanOrEqual(2);
  // Each 19rem wide, Motion too, its traces beside a small pad; and with room to spare, all scaled
  // up alike, until their row spans the 100rem the stage's content may.
  const scale = await cardScale(page);
  expect(scale).toBeGreaterThan(1);
  const width = (card: { width: number } | null) => Math.round(card!.width / scale);
  expect(cards.map(width)).toEqual([304, 304, 304, 304]);
  expect(last.x + last.width - first.x).toBeGreaterThan(1596);
  expect(last.x + last.width - first.x).toBeLessThanOrEqual(1600);
  // The heading, the drawing and the cards span 100rem at most, in the stage's middle.
  expect(Math.round(head!.width)).toBe(1600);
  expect(Math.abs(head!.x + head!.width / 2 - middle)).toBeLessThanOrEqual(2);
});

test('the Buttons card has a tile for every control, solid once pressed and ringed where it chattered, and each press is timed by the drawing', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const card = page.locator('#stage [data-tile="buttons"]');
  const tiles = card.locator('ul.buttons li');
  // Nothing pressed yet: every control's tile dashed, in the screen's order, and nothing counted.
  await expect(tiles.first()).toHaveAttribute('data-control', 'south');
  await expect(card.locator('ul.buttons li[data-seen="true"]')).toHaveCount(0);
  await expect(notYet(page).first()).toHaveText('A');
  await expect(tiles.first().locator('[data-said]')).toHaveText('A, not yet pressed');
  await expect(card).not.toContainText(/\d+ of \d+/);
  await expect(card.getByRole('button', { name: 'Reset counts' })).toHaveCount(0);
  const count = await tiles.count();
  // The drawing above it, whose size and place no press changes.
  const frame = page.locator('.stage .frame');
  const drawn = async () => {
    const { x, y, width, height } = (await frame.boundingBox())!;
    return [x, y, width, height].map(Math.round);
  };
  const before = await drawn();

  // A bounces: its tile turns solid and is ringed in the bad colour, and says so to screen readers.
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.bounce());
  const south = card.locator('ul.buttons li[data-control="south"]');
  await expect(south).toHaveAttribute('data-seen', 'true');
  // Its label in the accent too, as its border is.
  const accentText = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent-text)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(south).toHaveCSS('color', accentText);
  await expect(card.locator('ul.buttons li.chattered')).toHaveCount(1);
  await expect(south.locator('[data-said]')).toContainText('A, chattered');
  await expect(notYet(page).first()).toHaveText('B');
  // No tile comes or goes, and the drawing keeps its size and place.
  await expect(tiles).toHaveCount(count);
  expect(await drawn()).toEqual(before);

  // Every bounce, in the Raw tab, lists it.
  await openTab(page, 'Raw');
  const every = page.locator('#details [data-bounces]');
  await every.getByText('Every bounce').click();
  await expect(every.locator('li')).toHaveCount(1);
  await expect(every.locator('li')).toContainText('A released for 3 ms');

  // A press and its release: how long it was held shows by A on the drawing, to a tenth of a
  // millisecond, read every millisecond, newest last, and its tile says it to screen readers.
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.press(true));
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.press(false));
  const times = page.locator('#stage [data-press-times="south"] .time');
  await expect(times.last()).toHaveText(/^\d+(\.\d)?\sms$/);
  await expect(south.locator('[data-said]')).toHaveText(
    /^A, chattered, latest press \d+(\.\d)? ms$/
  );
  // A trigger pulled says how far in its tile, as its meter does, though not 0% at rest, and has
  // no press time, since its press is only how fast it is pulled.
  const trigger = card.locator('ul.buttons li[data-control="left_trigger"]');
  await expect(trigger.locator('.value')).toBeHidden();
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(128));
  await expect(trigger.locator('.value')).toHaveText('50%');
  await expect(trigger.locator('.value')).toBeVisible();
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.pullLeft(0));
  await expect(trigger).toHaveAttribute('data-seen', 'true');
  await expect(trigger.locator('.value')).toBeHidden();
  await expect(page.locator('#stage [data-press-times="left_trigger"]')).toHaveCount(0);
  // The press times fade out over a second and a half.
  await expect(times.last()).toHaveCSS('opacity', '0', { timeout: 5000 });
  expect(await drawn()).toEqual(before);
});

test('a tile in the Buttons card rings its control on the drawing for a moment, from a click or the keys', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  const tile = (control: string) =>
    page.locator(`#stage ul.buttons li[data-control="${control}"] button`);
  const ringed = page.locator('#stage .frame .asked');
  await expect(ringed).toHaveCount(0);
  await tile('north').click();
  await expect(ringed).toHaveAttribute('data-control', 'north');
  // The tiles are one stop for Tab, the one last chosen; the arrow keys move between them, and
  // Enter rings the one moved to.
  await expect(tile('north')).toHaveAttribute('tabindex', '0');
  await expect(tile('south')).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('ArrowLeft');
  await expect(tile('west')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tile('south')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(ringed).toHaveAttribute('data-control', 'south');
  // A moment on, the ring goes.
  await expect(ringed).toHaveCount(0, { timeout: 4000 });
});

test('through the Gamepad API, chatter is not counted, and the Buttons card says nothing of it', async ({
  page
}) => {
  // Read once a frame, a bounce falls between readings, so no tile is ever ringed for one, and
  // the card has no line on it.
  await fakeGamepads(page);
  await connectGamepad(page);
  const card = page.locator('#stage [data-tile="buttons"]');
  await expect(card).not.toContainText('Chatter');
  await expect(card.getByRole('button', { name: 'Use WebHID' })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, true));
  await expect(card.locator('ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(card.locator('ul.buttons li.chattered')).toHaveCount(0);
  await expect(card.locator('[data-bounces]')).toHaveCount(0);
});

test('the SOCD check reads a board that cleans a pair to neither, and play that reports both', async ({
  page
}) => {
  // A GP2040-CE board in XInput mode looks like an Xbox pad, so the check is reached from Games,
  // and the Controller tab says nothing of it until something is known. The test is the board:
  // set to Neutral, it reports neither of a pair held together.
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
  const dialog = page.locator('[data-dialog="socd"]');
  const open = async () => {
    await page.getByRole('button', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Opposite directions (SOCD)' }).click();
    await expect(dialog).toBeVisible();
  };

  await openTab(page, 'Controller');
  await expect(page.locator('[data-socd-results]')).toHaveCount(0);
  await expect(page.locator('#stage [data-tile="socd"]')).toHaveCount(0);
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
  // The check starts as its dialog opens, and its first step is said: the region comes empty, then
  // holds it.
  await open();
  await expect(step).toContainText('Hold left, add right');
  const live = page.locator('#socd [aria-live="polite"]');
  await expect(live).toContainText('Step 1 of 8 Hold left, add right');
  expect((await held()).slice(0, 2)).toEqual(['', expect.stringContaining('Step 1 of 8')]);

  // The check stops as its dialog closes, and starts afresh as it opens again; the one button keeps
  // focus as it turns.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-socd-results]')).toHaveCount(0);
  await open();
  const toggle = page.locator('#socd button');
  await expect(toggle).toHaveText('Stop checking');
  await toggle.click();
  await expect(step).toHaveCount(0);
  await expect(toggle).toHaveText('Check again');
  await expect(toggle).toBeFocused();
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

  const socd = page.locator('#socd');
  await expect(socd.locator('[data-socd="horizontal"]')).toHaveText('Neutral: neither');
  await expect(socd.locator('[data-socd="vertical"]')).toHaveText('Neutral: neither');
  await expect(socd).toContainText('games here receive neither too');
  await expect(toggle).toHaveText('Check again');
  await expect(toggle).toBeFocused();
  await expect(live).toHaveText(
    'Checked. Left + right: Neutral: neither. Up + down: Neutral: neither.'
  );

  // The Controller tab shows what is known from then on, with Check again.
  await dialog.getByRole('button', { name: 'Close' }).click();
  const results = page.locator('[data-socd-results]');
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText('Neutral: neither');
  await expect(results.getByRole('button', { name: 'Check again' })).toBeVisible();
  // Switched to Off by a hotkey, a dash reports both: what the board does now.
  await set('dpad_up', false);
  await set('dpad_left', true);
  await set('dpad_right', true);
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText(
    'Both reported while you played (1)'
  );
  await expect(results.locator('[data-socd="vertical"]')).toHaveText('Neutral: neither');
  // Kept as the tab is left and opened again.
  await openTab(page, 'Raw');
  await openTab(page, 'Controller');
  await expect(results.locator('[data-socd="horizontal"]')).toHaveText(
    'Both reported while you played (1)'
  );
});

test('the Motion card turns its pad with a DualSense read by the engine, and shows only where the sensors are read', async ({
  page,
  context
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  const card = page.locator('[data-tile="motion"]');
  await expect(card).toContainText('Pitch');
  // Laid flat, gravity straight down its y, from where the capture held it: gravity pulls the
  // tilt back true within a second or two of lying still. Its gyroscope drifts a little, and the
  // drift measured settles on what it reads only slowly, from wherever the recent readings stood
  // as the pad began to lie still, which turns on how long the page took to get this far: ten
  // seconds bring it to the hundredth the Raw tab shows, however long that was.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [-1, 0, 0, -1, 0, 0],
      [0, 0, 0, 0, 8192, 0, 1],
      9,
      'full'
    )
  );
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.lie([8, -16, 4, 0, 8192, 0, 12_001], 10)
  );
  await expect(card).toContainText(/Pitch\s*0\.0°\s*Roll\s*0\.0°/);
  const inked = (selector: string) =>
    page.evaluate((selector) => {
      const canvas = document.querySelector<HTMLCanvasElement>(selector);
      if (!canvas || canvas.width === 0) return 0;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) count++;
      return count;
    }, selector);
  // The pad, large, drawn inside the card at every width, with the sensors' traces beside it or
  // under it, never over it, and its angles for screen readers only.
  const angles = card.locator('.angles');
  const pad = card.locator('[data-pad3d]');
  const plots = card.locator('[data-motion-traces]');
  for (const width of [1366, 1280, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    const [inside, box, traces] = await Promise.all([
      card.boundingBox(),
      pad.boundingBox(),
      plots.boundingBox()
    ]);
    expect(box!.x + box!.width).toBeLessThanOrEqual(inside!.x + inside!.width);
    expect(traces!.x + traces!.width).toBeLessThanOrEqual(inside!.x + inside!.width);
    expect(traces!.x >= box!.x + box!.width - 1 || traces!.y >= box!.y + box!.height - 1).toBe(
      true
    );
    await expect.poll(() => inked('[data-tile="motion"] [data-pad3d]')).toBeGreaterThan(2000);
    expect((await angles.boundingBox())!.width).toBeLessThanOrEqual(1);
  }
  await expect(angles).toContainText(/Pitch\s*0\.0°/);

  // Its figures are in the Raw tab: the tilt, and the gyroscope's drift, measured while the pad
  // lay still: 8, -16 and 4 raw units.
  await openTab(page, 'Raw');
  await expect(page.locator('[data-motion-tilt]')).toContainText(/Pitch\s*0\.0°/);
  await expect(page.locator('[data-gyro-drift]')).toHaveText(
    'At rest it reads X 0.49, Y -0.98, Z 0.24 °/s: its drift, which the turning pad leaves out.'
  );

  // What the sensors read, as traces in the card alone, not in the Raw tab: they draw, and the
  // gyroscope's range grows as the pad turns fast.
  await expect(page.locator('#details [data-motion-traces]')).toHaveCount(0);
  await expect
    .poll(() => inked('[data-tile="motion"] [data-motion-traces] canvas'))
    .toBeGreaterThan(50);
  const traces = page.locator('[data-tile="motion"] [data-motion-traces]');
  await expect(traces.locator('[data-gyro-range]')).toHaveText('±90');
  await expect(traces.locator('[data-accel-range]')).toHaveText('±2');
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.extras(
      [-1, 0, 0, -1, 0, 0],
      [0, 20000, 0, 0, 8192, 0, 1],
      9,
      'full'
    )
  );
  await expect(traces.locator('[data-gyro-range]')).not.toHaveText('±90');

  // Through the Gamepad API, a pad's sensors go unread and its reports uncounted, so neither card
  // shows, and the Raw tab has no motion readout. An Xbox pad has no sensors at all.
  const browser = await context.newPage();
  await fakeGamepads(browser);
  await connectGamepad(browser);
  await expect(browser.locator('#stage [data-tile="buttons"]')).toBeVisible();
  await expect(browser.locator('[data-tile="motion"]')).toHaveCount(0);
  await expect(browser.locator('[data-tile="rate"]')).toHaveCount(0);
  await openTab(browser, 'Raw');
  await expect(browser.locator('[data-motion-tilt]')).toHaveCount(0);
  const xbox = await context.newPage();
  await fakeGamepads(xbox, XBOX_360);
  await connectGamepad(xbox);
  await expect(xbox.locator('#stage [data-tile="buttons"]')).toBeVisible();
  await expect(xbox.locator('[data-tile="motion"]')).toHaveCount(0);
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

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: "Shoot 'em up", exact: true }).click();
  const dialog = page.getByRole('dialog', { name: "Shoot 'em up test" });
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  // The field says where the plane is, ten times a second, and its canvas draws it.
  const field = dialog.locator('[data-field]');
  const planeAt = async () => {
    const [x, y] = ((await field.getAttribute('data-plane')) ?? '').split(' ').map(Number);
    return { x, y };
  };
  const inked = () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-field] canvas');
      if (!canvas || canvas.width === 0) return 0;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) count++;
      return count;
    });
  await expect(field).toBeVisible();
  await expect.poll(inked).toBeGreaterThan(100);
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
  await expect.poll(async () => (await planeAt()).x).toBeLessThan(start.x);
  await expect.poll(async () => (await planeAt()).y).toBeLessThan(start.y);

  // The left stick pushed takes over, and then the right.
  await act('tilt', 0, 1);
  await expect(reading('steering')).toHaveText('Left stick');
  await act('tilt', 0, 0);
  await act('tilt', 2, 1);
  await expect(reading('steering')).toHaveText('Right stick');
  await act('tilt', 2, 0);
  await expect(reading('angles')).toHaveText('Left 1 of 72 · right 1 of 72');
  await expect(reading('dead-zone')).toContainText('Left');
  await expect(dialog.locator('[data-source-note]')).toContainText('a quick input can be missed');
});

test("where the browser gives no 2D canvas, the shoot 'em up test says so, and still reads the pad @games", async ({
  page
}) => {
  // A browser that will not make a 2D context gives the field's canvas none.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind === '2d' && this.closest('[data-field]')
        ? null
        : getContext.call(this, kind, ...rest);
    } as typeof getContext;
  });
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: "Shoot 'em up", exact: true }).click();
  const dialog = page.getByRole('dialog', { name: "Shoot 'em up test" });
  await expect(dialog.locator('[data-unable]')).toHaveText(
    'This browser cannot draw the game here. The readings still read the controller.'
  );
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(14, true));
  await expect(dialog.locator('[data-reading="steering"] .value')).toHaveText('D-pad');
});

test("the Polling rate card asks the engine for a pad's full stream, and shows the time between reports", async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  const asked = () => page.evaluate(() => (window as unknown as Fakes).fakeEngine.asked);
  // While the card shows, the engine sends a row for every report.
  await expect.poll(asked).toEqual(['full']);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.still(200, 4000));
  const card = page.locator('[data-tile="rate"]');
  const spread = card.locator('[data-timing-spread]');
  await expect(spread.locator('dt')).toHaveText([
    'Median interval',
    'Jitter (p99−median)',
    'Longest gap'
  ]);
  await expect(spread).toContainText(/Median interval\s*4\.00 ms/);
  await expect(spread.locator('[data-jitter]')).toHaveText('0.00 ms');
  await expect(
    card.getByRole('img', { name: /histogram of the latest \d+ intervals/ })
  ).toBeVisible();

  // Thinned again by the Raw tab's box, the card keeps its rate and leaves out what only every
  // report's time can tell.
  await openTab(page, 'Raw');
  await page.getByRole('checkbox', { name: 'Send every sample (no thinning)' }).uncheck();
  await expect.poll(asked).toEqual(['full', 'thinned']);
  await expect(spread).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakeEngine.rate(250, 'reports'));
  await expect(card).toContainText('250 Hz');
});

test("a DualSense the engine's HID reader reads is named by its model, and its drawing follows a press, the d-pad and a trigger", async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  // Named by its model, which its ids give, at the stage's head and in its Controller tab.
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
  await openTab(page, 'Controller');
  await expect(page.locator('article.controller dd[data-model="sony-dualsense"]')).toHaveText(
    'Sony DualSense'
  );

  // Its sticks centred first: the fake declares every axis at 0, the bottom of a DualSense's.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.move([128, 128, 128, 128, 0, 0])
  );
  const drawn = (selector: string) => page.locator(`#stage .live-pad ${selector}`);
  const button = (index: number, down: boolean) =>
    page.evaluate(([index, down]) => (window as unknown as Fakes).fakeEngine.button(index, down), [
      index,
      down
    ] as const);
  // In the HID reader's order, from the pad's report: ✕ is its second button, up its fourteenth.
  await button(1, true);
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await button(1, false);
  await expect(drawn('[data-control="south"]')).not.toHaveClass(/pressed/);
  await button(13, true);
  await expect(drawn('[data-control="dpad_up"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="dpad_down"]')).not.toHaveClass(/pressed/);
  await button(13, false);
  await expect(drawn('[data-control="dpad_up"]')).not.toHaveClass(/pressed/);

  // L2 half pulled: filled halfway, and pressed, being past the press point.
  await page.evaluate(() =>
    (window as unknown as Fakes).fakeEngine.move([128, 128, 128, 128, 128, 0])
  );
  await expect(drawn('[data-control="left_trigger"] .rise')).toHaveCSS('--value', /^0\.50/);
  await expect(drawn('[data-control="left_trigger"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="right_trigger"]')).not.toHaveClass(/pressed/);
});

test('two pads the engine reads stand side by side, a tab each, and input chooses which shows', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const name = page.locator('#stage [data-pad-name] .name');
  // A DualSense plugged in beside the XInput pad, which the engine declares as it comes: a tab of
  // its own, chosen by its input.
  const second = await page.evaluate(
    (declared) => (window as unknown as Fakes).fakeEngine.plug(declared),
    hidDevice()
  );
  const tabs = page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
  await expect(tabs.nth(1)).toContainText('Sony');
  await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true');
  const press = (down: boolean) =>
    page.evaluate(([id, down]) => (window as unknown as Fakes).fakeEngine.buttonOf(id, 1, down), [
      second,
      down
    ] as const);
  await press(true);
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(name).toHaveText('Sony DualSense');
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await press(false);

  // The first's tab chooses it again, and All draws both.
  await tabs.nth(0).click();
  await expect(name).toHaveText('Unnamed controller');
  await page.getByRole('button', { name: 'All 2' }).click();
  await expect(page.locator('.stage .live-pad')).toHaveCount(2);
});

test('an XInput pad the engine reads is asked which pad it is, drawn in the layout chosen, kept for it, and copies its details', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fakeEngine(page);
  await waitForEngine(page);
  // Microsoft's ids, which every XInput pad presents: the stage's heading says what it presents
  // as, and its Controller tab asks which pad it is.
  const heading = page.locator('#stage [data-pad-name]');
  await expect(heading.locator('.about')).toHaveText('Presents as Microsoft Xbox 360 Controller');
  await openTab(page, 'Controller');
  const card = page.locator('article.controller');
  const question = card.locator('[data-question="which-pad"]');
  await expect(question).toBeVisible();
  await question.locator('button[data-model="gp2040-ce"]').click();
  await expect(question).toHaveCount(0);
  await expect(card.locator('dd[data-model="gp2040-ce"]')).toBeVisible();
  await expect(heading.locator('.name')).toHaveText('Open Stick Community GP2040-CE');

  // Layout draws it as chosen, with the labels chosen on the drawing.
  const layout = page.locator('#stage').getByRole('button', { name: 'Layout', exact: true });
  await layout.click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Arcade stick', exact: true })
    .click();
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
  await page
    .locator('#stage .frame')
    .getByRole('group', { name: 'Labels', exact: true })
    .getByRole('button', { name: 'PlayStation', exact: true })
    .click();
  await expect(layout).toHaveAttribute('title', 'Arcade stick · PlayStation');

  // The answer and the drawing are kept for its device key.
  await page.reload();
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  await expect(heading.locator('.name')).toHaveText('Open Stick Community GP2040-CE');
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
  await expect(layout).toHaveAttribute('title', 'Arcade stick · PlayStation');

  // Copy details says the engine reads it, and what it measures.
  await openTab(page, 'Controller');
  const send = card.locator('[data-send]');
  await send.getByRole('button', { name: 'Copy details' }).click();
  await expect(send.getByRole('button', { name: 'Copied' })).toBeVisible();
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
  expect(text).toMatch(/^Source: the PadBench engine$/m);
  expect(text).toMatch(/^Key: 045e:028e$/m);
  expect(text).toMatch(/^Model: gp2040-ce$/m);
  expect(text).toMatch(/^Presents as: Microsoft Xbox 360 Controller$/m);
  expect(text).toMatch(/^Button changes: sampled every 1\.0 ms/m);
  expect(text).toMatch(/^Polling rate: state changes only$/m);
});

test('Check every control walks a pad the engine reads through each control, and records it', async ({
  page
}, info) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const ids = (xinputDevice().buttons as { id: string }[]).map((button) => button.id);
  const engine = (call: 'button' | 'move', ...args: unknown[]) =>
    page.evaluate(
      ([call, args]) => {
        const fake = (window as unknown as Fakes).fakeEngine;
        if (call === 'button') fake.button(args[0] as number, args[1] as boolean);
        else fake.move(args[0] as number[]);
      },
      [call, args] as const
    );
  await openTab(page, 'Controller');
  const card = page.locator('article.controller');
  await card.locator('[data-send]').getByRole('button', { name: 'Check every control' }).click();
  const dialog = page.getByRole('dialog', { name: 'Check every control' });
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('[data-notice="recording"] .message')).toHaveText(/^Recording /);

  // Each control as it is asked for: a button pressed, a trigger pulled all the way, a stick
  // rolled round in eight directions, past halfway, until every one is done.
  const asked = dialog.locator('[data-asked]');
  const progress = dialog.locator('[data-progress]');
  await expect(progress).toHaveText(/^Step 1 of \d+$/);
  const total = Number((await progress.textContent())!.match(/of (\d+)/)![1]);
  for (let step = 1; step <= total; step++) {
    await expect(progress).toHaveText(`Step ${step} of ${total}`);
    const control = (await asked.getAttribute('data-asked'))!;
    if (control.startsWith('roll_')) {
      const [x, y] = control === 'roll_left' ? [0, 1] : [2, 3];
      for (let direction = 0; direction < 8; direction++) {
        const turn = (2 * Math.PI * direction) / 8;
        const row = [0, 0, 0, 0, 0, 0];
        row[x] = Math.round(30_000 * Math.cos(turn));
        row[y] = Math.round(30_000 * Math.sin(turn));
        await engine('move', row);
      }
      await expect(dialog.locator(`[data-asked="${control}"]`)).toHaveCount(0);
      await engine('move', [0, 0, 0, 0, 0, 0]);
    } else if (control.endsWith('_trigger')) {
      const row = [0, 0, 0, 0, 0, 0];
      row[control === 'left_trigger' ? 4 : 5] = 255;
      await engine('move', row);
      await expect(asked).not.toHaveAttribute('data-asked', control);
      await engine('move', [0, 0, 0, 0, 0, 0]);
    } else {
      expect(ids, `${control} is one of its buttons`).toContain(control);
      await engine('button', ids.indexOf(control), true);
      await expect(asked).not.toHaveAttribute('data-asked', control);
      await engine('button', ids.indexOf(control), false);
    }
  }
  await expect(dialog.locator('[data-check-over]')).toContainText(
    `Check over: ${total} of ${total} done.`
  );
  await expect(page.locator('[data-notice="recording"]')).toHaveCount(0);

  // Its recording says the engine read it.
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save the recording' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^padbench-engine-\d{8}-\d{6}\.jsonl$/);
  const path = info.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  const header = JSON.parse(readFileSync(path, 'utf8').split('\n')[0]);
  expect(header).toMatchObject({ type: 'recording', format: 1, source: 'engine' });
  expect(header.details).toContain(`Check of every control: ${total} of ${total} done`);
});

test("the guided capture records a DualSense the engine's HID reader passes on the reports of", async ({
  page
}) => {
  await fakeEngine(page, hidDevice());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  // Its USB report after the id, 63 bytes: the sticks centred, the hat centred, and ✕ held where
  // byte 7 says so.
  const report = (held = false) => {
    const bytes = new Array<number>(63).fill(0);
    bytes.splice(0, 4, 128, 128, 128, 128);
    bytes[7] = held ? 0x28 : 0x08;
    return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  };
  const repeat = (data: string) =>
    page.evaluate((data) => (window as unknown as Fakes).fakeEngine.repeat(1, data), data);
  await repeat(report());
  await openTab(page, 'Raw');
  const card = page.locator('article.controller');
  await card.getByText('Raw reports').click();
  await card.getByRole('button', { name: 'Start a guided capture' }).click();

  // The pad at rest is recorded by itself, from the reports the engine passes on.
  const prompt = card.locator('.capture .prompt');
  await expect(prompt).toContainText('Recording the controller at rest.');
  await expect(prompt).toHaveText('Hold the bottom face button, ✕.', { timeout: 3000 });
  // ✕ held for a second is recorded, and the next step waits for the pad to be let go.
  await repeat(report(true));
  await expect(prompt).toContainText('Recording. Keep holding.');
  await expect(prompt).toHaveText(
    'Hold the right face button, ○. Recorded. Let go of everything first.',
    { timeout: 3000 }
  );
  await repeat(report());
  await expect(prompt).toHaveText('Hold the right face button, ○.');

  // Everything else skipped, to the end: the file holds the pad as the engine described it.
  const skip = card.getByRole('button', { name: 'Skip' });
  while ((await skip.count()) > 0) await skip.click();
  const save = card.getByRole('button', { name: 'Save the capture' });
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toMatch(/^054c-0ce6-usb-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file.padbench_capture).toBe(2);
  expect(file.device).toMatchObject({ vendor: '054c', product: '0ce6', bus: 'usb' });
  // Each step's reports as the engine passed them on: at rest, and with ✕ held.
  expect(
    file.steps.map(({ key, buttons }: { key: string; buttons: string[] }) => [key, buttons])
  ).toEqual([
    ['rest', []],
    ['south', ['south']]
  ]);
  const [rest, south] = file.steps as { reports: { id: number; data: string }[] }[];
  expect(rest.reports[0]).toEqual({ id: 1, data: report() });
  expect(south.reports[0]).toEqual({ id: 1, data: report(true) });
});

/** Opens a game from Games for the pad the engine reads, and checks its top card names the
 * engine, which reads every input, so the card says no more and offers nothing. */
async function engineGame(page: Page, game: string, title: string) {
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: game, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: title });
  const note = dialog.locator('[data-source-note]');
  await expect(note.locator('[data-reading="engine"]')).toHaveText(
    'Reading Unnamed controller through the PadBench engine.'
  );
  await expect(note.getByRole('button', { name: 'Use WebHID' })).toHaveCount(0);
  return dialog;
}

/** Presses or lets go of the XInput pad's buttons, by their ids, one after another. */
async function xinputButtons(page: Page, changes: [id: string, down: boolean][]): Promise<void> {
  const ids = (xinputDevice().buttons as { id: string }[]).map((button) => button.id);
  for (const [id, down] of changes) {
    await page.evaluate(
      ([index, down]) => (window as unknown as Fakes).fakeEngine.button(index, down),
      [ids.indexOf(id), down] as const
    );
  }
}

test('the fighting-game test reads a pad the engine reads, and marks a command performed @games', async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const dialog = await engineGame(page, 'Fighting game', 'Fighting-game test');
  await expect(dialog.locator('[data-history]')).toBeAttached();
  // Down, down and forward, forward, then X, a punch: 236P, each step two frames at 60 a second
  // after the last, however slowly the page goes, as the engine stamps a player's presses.
  const ids = (xinputDevice().buttons as { id: string }[]).map((button) => button.id);
  const at = (id: string) => ids.indexOf(id);
  await page.evaluate((steps) => (window as unknown as Fakes).fakeEngine.play(steps, 33_333), [
    [[at('dpad_down'), true]],
    [[at('dpad_right'), true]],
    [[at('dpad_down'), false]],
    [
      [at('dpad_right'), false],
      [at('west'), true]
    ],
    [[at('west'), false]]
  ] as [number, boolean][][]);
  const row = dialog.locator('li[data-motion="236"]');
  await expect(row).toHaveAttribute('data-performed', 'true');
  await expect(row).toContainText('236P,');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
});

test("the shoot 'em up test reads a pad the engine reads, whose d-pad flies the plane @games", async ({
  page
}) => {
  await fakeEngine(page);
  await waitForEngine(page);
  const dialog = await engineGame(page, "Shoot 'em up", "Shoot 'em up test");
  const field = dialog.locator('[data-field]');
  await expect(field).toBeVisible();
  const planeAt = async () => {
    const [x, y] = ((await field.getAttribute('data-plane')) ?? '').split(' ').map(Number);
    return { x, y };
  };
  const start = await planeAt();
  await xinputButtons(page, [
    ['dpad_up', true],
    ['dpad_left', true]
  ]);
  await expect.poll(async () => (await planeAt()).x).toBeLessThan(start.x);
  await expect.poll(async () => (await planeAt()).y).toBeLessThan(start.y);
  await xinputButtons(page, [
    ['dpad_up', false],
    ['dpad_left', false]
  ]);
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('steering')).toHaveText('D-pad');
  await expect(reading('diagonals')).toHaveText('1 of 4');
});

test('the first-person shooter test reads a pad the engine reads, whose right stick turns the view @games', async ({
  page
}) => {
  // Drawn in software where there is no GPU, the view takes a few frames a second.
  test.slow();
  await fakeEngine(page);
  await waitForEngine(page);
  const dialog = await engineGame(page, 'First-person shooter', 'First-person shooter test');
  await expect(dialog.locator('[data-view]')).toBeVisible();
  // The right stick pushed right half way, then all the way, each held for a few of the page's
  // frames, so the game reads every one, then let go.
  for (const x of [16_384, 32_767, 0]) {
    await page.evaluate(async (x) => {
      (window as unknown as Fakes).fakeEngine.move([0, 0, x, 0, 0, 0]);
      for (let k = 0; k < 4; k++) await new Promise((done) => requestAnimationFrame(done));
    }, x);
  }
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('reach')).toHaveText('100%', { timeout: 15_000 });
  // Looking round began the game.
  await expect(dialog.locator('[data-hud]')).not.toHaveAttribute('data-phase', 'waiting');
});

test('a generic pad the engine reads keeps its buttons numbered, until four presses guess them, which a notice says', async ({
  page
}) => {
  // The engine's description of a generic pad read through its descriptor, from the samples, at
  // ids no map names: its buttons only numbered, its d-pad from its hat.
  const sample = new URL('../../shared/protocol/messages/generic.jsonl', import.meta.url);
  const generic = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === 1);
  const name = 'DirectInput Pad';
  await fakeEngine(page, {
    ...generic,
    name,
    vendor: 0x1234,
    product: 0x0003,
    hid: { ...generic.hid, productName: name }
  });
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-engine', 'live');
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  const button = (index: number, down: boolean) =>
    page.evaluate(([index, down]) => (window as unknown as Fakes).fakeEngine.button(index, down), [
      index,
      down
    ] as const);
  const tile = (control: string) => page.locator(`#stage ul.buttons li[data-control="${control}"]`);
  await button(1, true);
  await expect(tile('button1')).toHaveAttribute('data-pressed', 'true');
  await button(1, false);

  // The notice says its buttons are only numbered, and opens the four presses that guess them,
  // each ringed on the drawing in turn.
  const notice = page.locator('[data-notice="unnamed"]');
  await expect(notice).toContainText(
    "PadBench doesn't know which of this controller's buttons is which yet"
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
    await expect(dialog.locator('.pad-drawing .asked')).toHaveAttribute('data-control', step);
    await button(index, true);
    await button(index, false);
  }
  await expect(dialog.locator('[data-guess-over]')).toHaveText(
    "PadBench now guesses which of this controller's buttons is which from your presses, in this browser."
  );
  await dialog.getByRole('button', { name: 'Done' }).click();

  // The rest are named as the mappings that agree with the presses name them, and a notice says
  // the names are a guess.
  await button(1, true);
  await expect(tile('east')).toHaveAttribute('data-pressed', 'true');
  await button(1, false);
  await expect(notice).toHaveCount(0);
  await expect(page.locator('[data-notice="guessed"]')).toContainText(
    "PadBench guessed which of this controller's buttons is which from the ones you pressed"
  );
});

test('a pad the engine reads that nothing places is drawn by a guess, which a notice says', async ({
  page
}) => {
  // The samples' pad with no ids and no name, through a dongle: nothing says what it is.
  const devices = new URL('../../shared/protocol/messages/devices.jsonl', import.meta.url);
  const unplaced = readFileSync(devices, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device' && message.id === 6);
  await fakeEngine(page, unplaced);
  await page.goto('/');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'pad');

  // Change layout opens the layout picker; a layout chosen is no guess.
  await notice.getByRole('button', { name: 'Change layout' }).click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Fight pad', exact: true })
    .click();
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'fight-pad');
  await expect(notice).toHaveCount(0);
});

test('the Sticks card traces a stick read through the Gamepad API round its edge, and measures its drift once let go', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.locator('#stage [data-stick-circle="left"]')).toBeVisible();
  await expect(figure(page, 'left', 'edge')).toHaveText('Rotate slowly');
  await expect(figure(page, 'left', 'error')).toHaveText('—');
  await expect(drift(page, 'left')).toHaveText('—');
  // Round its gate at full travel, a step each frame, as the page reads the pad once a frame:
  // reached 100% all the way, 0% off it on average.
  await page.evaluate(async () => {
    const pad = (window as unknown as Fakes).fakePad;
    for (let step = 0; step <= 120; step++) {
      const turn = (step / 120) * 2 * Math.PI;
      pad.tilt(0, Math.cos(turn));
      pad.tilt(1, Math.sin(turn));
      await new Promise((done) => requestAnimationFrame(done));
    }
  });
  await expect(figure(page, 'left', 'edge')).toHaveText('100%–100%');
  await expect(figure(page, 'left', 'error')).toHaveText('0%');
  // Let go from its edge to rest a little off centre: its drift is where it rests.
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(1, 0));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.tilt(0, 0.048));
  await expect(drift(page, 'left')).toHaveText('4.8%');
  await expect(drift(page, 'right')).toHaveText('—');
});

test('the SOCD check reads a pad through the Gamepad API whose d-pad reports both of a pair', async ({
  page
}) => {
  await fakeGamepads(page);
  await connectGamepad(page);
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
  // The standard mapping's d-pad, 12 to 15, and its bottom face button, ✕, the attack that ends
  // each step; each change read by the page's next poll.
  const [UP, DOWN, LEFT, RIGHT, CROSS] = [12, 13, 14, 15, 0];
  const set = async (index: number, down: boolean) => {
    await page.evaluate(
      ([index, down]) => (window as unknown as Fakes).fakePad.press(index, down),
      [index, down] as const
    );
    await afterPoll(page);
  };
  const step = page.locator('[data-socd-step]');
  const attack = async (next?: string) => {
    await set(CROSS, true);
    await set(CROSS, false);
    if (next) await expect(step).toContainText(next);
  };
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Opposite directions (SOCD)' }).click();
  await expect(step).toContainText('Hold left, add right');

  await set(LEFT, true);
  await set(RIGHT, true);
  await attack('Let go of left');
  await set(LEFT, false);
  await attack('Keep right held, add left');
  await set(LEFT, true);
  await attack('Let go of right');
  await set(RIGHT, false);
  await attack('Let go of everything, hold up');
  await set(LEFT, false);
  await set(UP, true);
  await set(DOWN, true);
  await attack('Let go of up');
  await set(UP, false);
  await attack('Keep down held, add up');
  await set(UP, true);
  await attack('Let go of down');
  await set(DOWN, false);
  await attack();

  const socd = page.locator('#socd');
  await expect(socd.locator('[data-socd="horizontal"]')).toHaveText('Both reported');
  await expect(socd.locator('[data-socd="vertical"]')).toHaveText('Both reported');
  await expect(socd.locator('[aria-live="polite"]')).toHaveText(
    'Checked. Left + right: Both reported. Up + down: Both reported.'
  );
});
