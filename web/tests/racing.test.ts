import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { changed, colours, row, shot } from './images';

// The racing test (docs/plan.md, The racing test), opened from Games: its circuit drawn in 3D, a
// DualSense in the app turned like a wheel to steer, its motion sent by a fake engine, and its
// triggers' effects written back to it and put back as the game closes; and through the Gamepad
// API, which passes on no motion, steered by the left stick, with Use WebHID in the card at the top,
// which moves the test to WebHID's reading of the pad, whose motion steers. And the card every
// game has at its top, which names the pad and its source, with Use WebHID there too.

// The speed starts in km/h or mph by the browser's language, so the tests set it: Canadian
// English, in km/h.
test.use({ locale: 'en-CA' });

/** How the fake engine's pad is held: turned as a wheel, anticlockwise as the player sees it, in
 * degrees, and its triggers and left stick across, from 0 to 1 and from -1 to 1. */
interface Held {
  turn: number;
  throttle: number;
  brake: number;
  stick: number;
}

type Fakes = {
  pad: { hold(held: Partial<Held>): void; press(button: number): void };
  /** The commands the page sent the engine, but its clock's. */
  sent: { type: string; side?: string; effect?: string; strong?: number; weak?: number }[];
};

/** The engine's declaration of a DualSense read through its HID reader, from the samples, as one
 * whose trigger effects the engine can set. */
function dualSense(): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/hid.jsonl', import.meta.url);
  const device = readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
  return { ...device, caps: { ...device.caps, triggers: 'write' } };
}

/** Fakes the Tauri host with an engine whose one pad, a DualSense, reports every 4 ms, held as
 * `pad.hold` says: its turn followed at most 120° a second, which its gyroscope reports, and its
 * accelerometer reading gravity as the turn puts it, wobbling by its smallest step across the pad
 * from one report to the next, as a real one does. */
async function fakeEngine(page: Page): Promise<void> {
  await page.addInitScript((declared: Record<string, unknown>) => {
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: { id: number } | undefined;
    let index = 0;
    let seq = 100;
    const engineNow = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      if (!channel) return;
      callbacks.get(channel.id)?.({ message: JSON.stringify({ ...message, seq: seq++ }), index });
      index++;
    };
    const fakes = window as unknown as Fakes;
    fakes.sent = [];
    const held: Held = { turn: 0, throttle: 0, brake: 0, stick: 0 };
    /** Button changes waiting for the next batch, and how many went before. */
    const presses: number[][] = [];
    let changes = 0;
    fakes.pad = {
      hold: (change) => Object.assign(held, change),
      press: (button) => {
        const t = engineNow();
        presses.push([t, button, 1], [t + 60_000, button, 0]);
      }
    };
    let turn = 0;
    const raw = (share: number) => Math.round(Math.max(0, Math.min(255, share * 255)));
    const axes = () => [
      raw(0.5 + held.stick / 2),
      128,
      128,
      128,
      raw(held.brake),
      raw(held.throttle)
    ];
    const RADIANS = Math.PI / 180;
    const motion = (t: number, rate: number) => [
      0,
      0,
      Math.round((rate * 32768) / 2000),
      Math.round(Math.sin(turn * RADIANS) * 8192) + (Math.round(t / 4000) % 2),
      Math.round(Math.cos(turn * RADIANS) * 8192),
      0,
      (t * 3) % 2 ** 32
    ];
    const device: Record<string, unknown> = {
      ...declared,
      id: 1,
      state: {
        ...(declared.state as object),
        held: [],
        axes: axes(),
        motion: motion(engineNow(), 0)
      }
    };
    let last = 0;
    const stream = () => {
      const now = engineNow();
      const a: number[][] = [];
      const m: number[][] = [];
      for (let t = last + 4000; t <= now; t += 4000) {
        const step = Math.max(-0.48, Math.min(0.48, held.turn - turn));
        turn += step;
        m.push([t, ...motion(t, step / 0.004)]);
        last = t;
      }
      if (m.length === 0) return;
      a.push([last, ...axes()]);
      const b = presses.filter(([t]) => t <= last);
      presses.splice(0, b.length);
      send({ type: 'batch', id: 1, n: changes, b, a, m });
      changes += b.length;
    };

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
              session: 'e2e00003',
              protocol: '0.1',
              engine: '0.1.0',
              t: engineNow(),
              keyboard: false
            });
            last = engineNow();
            send({ ...device, t: last, n: 0, stream: 'thinned' });
            send({ type: 'ack', req, ok: true, code: 'ok' });
            setInterval(stream, 8);
          });
          return null;
        }
        if (cmd === 'engine_send') {
          const command = args.command as { type: string; req: number };
          setTimeout(() => {
            if (command.type === 'clock') {
              send({ type: 'clock', req: command.req, t: engineNow() });
              return;
            }
            fakes.sent.push(command);
            send({ type: 'ack', req: command.req, ok: true, code: 'ok' });
          });
          return null;
        }
        throw 'invalid_command';
      }
    };
  }, dualSense());
}

/** Holds the pad as given for `ms`. */
async function hold(page: Page, held: Partial<Held>, ms = 0): Promise<void> {
  await page.evaluate((held) => (window as unknown as Fakes).pad.hold(held), held);
  if (ms > 0) await page.waitForTimeout(ms);
}

/** The trigger effects the page sent the engine, as side and the effect's first byte, its kind. */
async function effects(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (window as unknown as Fakes).sent
      .filter(({ type }) => type === 'trigger')
      .map(({ side, effect }) => `${side} ${effect!.slice(0, 2)}`)
  );
}

test('the racing test draws its circuit, steers by the pad turned like a wheel, and puts the triggers back @games', async ({
  page
}) => {
  // Drawn in software where there is no GPU, the view takes a few frames a second, and this test
  // waits on dozens of them, so it has three times the usual time.
  test.slow();
  await fakeEngine(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'live');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Racing', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Racing test' });
  await expect(dialog).toBeVisible();
  const view = dialog.locator('[data-view]');
  const hud = dialog.locator('[data-hud]');
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(view).toBeVisible();
  await expect(dialog.locator('[data-unable]')).toHaveCount(0);
  await expect(dialog.locator('[data-message]')).toHaveText(
    'Turn the controller to steer, and pull R2 to drive'
  );
  // The controls, by the pad's own labels.
  await expect(dialog.locator('[data-action="steer"]')).toHaveText('Steer Turn the controller');
  await expect(dialog.locator('[data-action="throttle"]')).toHaveText('Throttle R2');
  await expect(dialog.locator('[data-action="recentre"]')).toHaveText('Recentre R3');
  // The card at the top names the pad and its source, and offers nothing.
  const note = dialog.locator('[data-source-note]');
  await expect(note.locator('p')).toHaveText('Reading Sony DualSense through the PadBench engine.');
  await expect(note.getByRole('button')).toHaveCount(0);

  // It draws the circuit under a sky, in many colours.
  await expect.poll(async () => colours(await shot(view)), { timeout: 15_000 }).toBeGreaterThan(60);
  const before = await shot(view);
  const [r, g, b] = row(before, 2);
  expect(b).toBeGreaterThan(r);
  expect(b).toBeGreaterThan(g - 10);

  // The motion sensors' rows reach the page, 250 a second.
  await expect(reading('rows')).toHaveText('250 a second');
  // Lying still a second and more, its gyroscope reads no drift and no noise.
  await expect(reading('drift')).toHaveText('0°/s', { timeout: 10_000 });
  await expect(reading('noise')).toHaveText('0°/s');

  // A DualSense takes the game's trigger effects: the brake's slope and the throttle's
  // resistance, each its own.
  await expect.poll(() => effects(page)).toEqual(['left 21', 'right 21']);

  // Under the wheel, the brake and the throttle are named by the pad's labels, and the speed is
  // in km/h.
  await expect(hud.locator('[data-brake]')).toHaveText('L2');
  await expect(hud.locator('[data-throttle]')).toHaveText('R2');
  await expect(hud.locator('[data-speed] .unit')).toHaveText('km/h');

  // Turned 30° to the left, at full lock's 90°, it steers a third of the way left, and the wheel
  // turns as the pad does.
  await hold(page, { turn: 30 });
  await expect(hud.locator('[data-steer]')).toHaveAttribute('data-steer', '0.33');
  await expect(hud.locator('[data-wheel]')).toHaveAttribute('data-wheel', '30');
  // The accelerometer's smallest step across the pad: about 0.007° of steering.
  await expect(reading('angle-step')).toHaveText('0.007°');
  // Held there a second and a half, through a corner as it were, it holds steady to a hair.
  await expect
    .poll(async () => parseFloat((await reading('steady').textContent()) ?? ''), {
      timeout: 10_000
    })
    .toBeLessThan(0.05);

  // Straight again, R2 drives: the car moves, the view with it, and the game has begun.
  await hold(page, { turn: 0, throttle: 1 });
  await expect(hud.locator('[data-throttle]')).toHaveAttribute('data-throttle', '1.00');
  await expect
    .poll(async () => Number(await hud.locator('[data-speed] .value').textContent()), {
      timeout: 10_000
    })
    .toBeGreaterThan(20);
  await expect(dialog.locator('[data-message]')).toHaveCount(0);
  expect(changed(before, await shot(view))).toBeGreaterThan(0.05);
  await hold(page, { throttle: 0, brake: 0 });

  // Held 10° to the left, Recentre takes it as straight ahead.
  await hold(page, { turn: 10 }, 500);
  await dialog.getByRole('button', { name: 'Recentre' }).click();
  await expect(dialog.locator('[data-message]')).toHaveText('Straight ahead set');
  await expect(hud.locator('[data-steer]')).toHaveAttribute('data-steer', '0.00');

  // R3 recentres too, and Triangle switches to the bumper camera, low at the car's nose.
  await hold(page, { turn: -5 }, 300);
  await page.evaluate(() => (window as unknown as Fakes).pad.press(9));
  await expect(hud.locator('[data-steer]')).toHaveAttribute('data-steer', '0.00');
  const chased = await shot(view);
  await page.evaluate(() => (window as unknown as Fakes).pad.press(3));
  await expect
    .poll(async () => changed(chased, await shot(view)), { timeout: 15_000 })
    .toBeGreaterThan(0.2);

  // Closed, the view goes, and both triggers are set back to off.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-view]')).toHaveCount(0);
  await expect.poll(async () => (await effects(page)).at(-1)).toBe('both 05');
});

test('through the Gamepad API the racing test steers by the left stick, and says why @games', async ({
  page
}) => {
  test.slow();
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
    (window as unknown as { gamepad: unknown }).gamepad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      tilt(index: number, value: number) {
        pad.axes[index] = value;
        pad.timestamp = performance.now();
      }
    };
  });
  type Gamepad = { connect(): void; tilt(index: number, value: number): void };
  const tilt = async (value: number) => {
    await page.evaluate(async (value) => {
      (window as unknown as { gamepad: Gamepad }).gamepad.tilt(0, value);
      for (let k = 0; k < 2; k++) await new Promise((done) => requestAnimationFrame(done));
    }, value);
  };
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { gamepad: Gamepad }).gamepad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Racing', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Racing test' });
  await expect(dialog.locator('[data-action="steer"]')).toHaveText('Steer Left stick');
  // The card at the top says that WebHID would read the pad's turn, and offers it: where this
  // browser has WebHID, it chooses it on the pad; where it has none, it opens the dialog that says
  // where WebHID runs.
  const note = dialog.locator('[data-source-note]');
  await expect(note.locator('p')).toHaveText(
    "Reading Sony DualSense through the Gamepad API, which reads it once a frame, so a quick input can be missed. WebHID reads every input and the controller's motion, so you can steer by turning it."
  );
  const useWebHid = note.getByRole('button', { name: 'Use WebHID' });
  await expect(useWebHid).toBeVisible();
  if (await page.evaluate(() => 'hid' in navigator)) {
    await expect(useWebHid).not.toHaveAttribute('aria-haspopup');
  } else {
    await expect(useWebHid).toHaveAttribute('aria-haspopup', 'dialog');
  }
  const settings = dialog.locator('[data-racing-settings]');
  await expect(settings.getByRole('slider', { name: 'Full lock' })).toBeDisabled();
  await expect(settings.getByRole('button', { name: 'Recentre' })).toBeDisabled();
  await expect(dialog.locator('[data-action="recentre"]')).toHaveCount(0);

  // The left stick steers, pushed right to the right.
  await tilt(0.01);
  await tilt(0.5);
  await expect(dialog.locator('[data-steer]')).toHaveAttribute('data-steer', '-0.50');
  await expect(dialog.locator('[data-wheel]')).toHaveAttribute('data-wheel', '-45');
  await tilt(1);
  await tilt(0);
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('dead-zone')).toHaveText('none');
  await expect(reading('reach')).toHaveText('100%');
  // Each reading is its name and its value; what it means is in Help.
  await expect(dialog.locator('[data-reading="reach"] .about')).toHaveCount(0);
});

test('the racing test keeps its settings in this browser once changed @games', async ({ page }) => {
  await fakeEngine(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  const open = async () => {
    await page.getByRole('button', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Racing', exact: true }).click();
  };
  await open();
  const dialog = page.getByRole('dialog', { name: 'Racing test' });
  const settings = dialog.locator('[data-racing-settings]');
  const unit = dialog.locator('[data-hud] [data-speed] .unit');
  await expect(settings.locator('output')).toHaveText('90°');
  await expect(settings.getByRole('button', { name: 'km/h' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(unit).toHaveText('km/h');
  await expect(settings.getByRole('button', { name: 'Linear' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(settings.getByRole('button', { name: 'Defaults' })).toBeDisabled();
  await settings.getByRole('button', { name: 'Exponential' }).click();
  await settings.getByRole('slider', { name: 'Full lock' }).evaluate((input) => {
    (input as HTMLInputElement).value = '60';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(settings.locator('output')).toHaveText('60°');
  // The speed in mph, over the view at once.
  await settings.getByRole('button', { name: 'mph' }).click();
  await expect(unit).toHaveText('mph');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('padbench.racing') ?? 'null'))
  ).toEqual({ lock: 60, curve: 'exponential', speed: 'mph' });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'DualSense Wireless Controller' })).toBeVisible();
  await open();
  await expect(settings.locator('output')).toHaveText('60°');
  await expect(unit).toHaveText('mph');
  await settings.getByRole('button', { name: 'Defaults' }).click();
  await expect(settings.locator('output')).toHaveText('90°');
  await expect(unit).toHaveText('km/h');
  expect(await page.evaluate(() => localStorage.getItem('padbench.racing'))).toBeNull();
});

test.describe('in a browser speaking US English', () => {
  test.use({ locale: 'en-US' });

  test('the racing test starts the speed in mph, and Defaults goes back to it @games', async ({
    page
  }) => {
    await fakeEngine(page);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'DualSense Wireless Controller' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Racing', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Racing test' });
    const settings = dialog.locator('[data-racing-settings]');
    const unit = dialog.locator('[data-hud] [data-speed] .unit');
    await expect(unit).toHaveText('mph');
    await expect(settings.getByRole('button', { name: 'mph' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(settings.getByRole('button', { name: 'Defaults' })).toBeDisabled();
    await settings.getByRole('button', { name: 'km/h' }).click();
    await expect(unit).toHaveText('km/h');
    await settings.getByRole('button', { name: 'Defaults' }).click();
    await expect(unit).toHaveText('mph');
    expect(await page.evaluate(() => localStorage.getItem('padbench.racing'))).toBeNull();
  });
});

/** Fakes the Gamepad API with a DualSense as Chrome lists it, and WebHID with the same pad on its
 * cable, which the picker approves and which, once opened, reports every 4 ms, as a real one does
 * even at rest: lying flat, still, its sensors' clock running. A worker would see the browser's
 * own WebHID rather than this one, so the page reads it itself. */
async function fakeWebHid(page: Page): Promise<void> {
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
    const report = (reportId: number, bytes: number) => ({
      reportId,
      items: [{ reportSize: 8, reportCount: bytes }]
    });
    /** How far the pad is turned like a wheel, anticlockwise as the player sees it, in degrees,
     * how far it is held to be turned, and when it last reported, in page milliseconds. */
    const wheel = { turned: 0, held: 0, at: 0 };
    class FakeDevice extends EventTarget {
      readonly vendorId = 0x054c;
      readonly productId = 0x0ce6;
      readonly productName = 'DualSense Wireless Controller';
      readonly collections = [
        { usagePage: 1, usage: 5, inputReports: [report(1, 63)], outputReports: [report(2, 47)] }
      ];
      opened = false;
      timer: ReturnType<typeof setInterval> | undefined;
      async open() {
        this.opened = true;
        wheel.at = performance.now();
        this.timer ??= setInterval(() => this.send(), 4);
      }
      async close() {
        this.opened = false;
      }
      async forget() {
        this.opened = false;
      }
      async receiveFeatureReport() {
        return new DataView(new ArrayBuffer(41));
      }
      async sendReport() {}
      async sendFeatureReport() {}
      /** Every USB report it sent since the last, 4 ms apart, as the browser hands them on in a
       * burst after a busy moment: sticks centred, nothing pressed, lying flat, 1 g up out of its
       * face, until it is turned like a wheel, which its gyroscope's z and its accelerometer's x
       * and y follow, and the sensors' clock as each was sent, a count of thirds of a
       * microsecond. */
      send() {
        if (!this.opened) return;
        for (let at = wheel.at + 4; at <= performance.now(); at += 4) {
          wheel.at = at;
          // The turn followed at most 120° a second, which the gyroscope reports.
          const step = Math.max(-0.48, Math.min(0.48, wheel.held - wheel.turned));
          wheel.turned += step;
          const radians = (wheel.turned * Math.PI) / 180;
          const bytes = new Uint8Array(63);
          bytes.set([128, 128, 128, 128]);
          bytes[7] = 0x08;
          const view = new DataView(bytes.buffer);
          view.setInt16(19, Math.round(((step / 0.004) * 32768) / 2000), true);
          view.setInt16(21, Math.round(Math.sin(radians) * 8192), true);
          view.setInt16(23, Math.round(Math.cos(radians) * 8192), true);
          view.setUint32(27, Math.round(at * 3000) >>> 0, true);
          const event = new Event('inputreport');
          Object.defineProperties(event, {
            device: { value: this },
            reportId: { value: 1 },
            data: { value: view }
          });
          this.dispatchEvent(event);
        }
      }
    }
    const device = new FakeDevice();
    const approved: FakeDevice[] = [];
    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [...approved],
      requestDevice: async () => {
        if (!approved.includes(device)) approved.push(device);
        return [device];
      }
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
    (window as unknown as { gamepad: { connect(): void } }).gamepad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    };
    (window as unknown as { wheel: { turn(degrees: number): void } }).wheel = {
      turn: (degrees) => void (wheel.held = degrees)
    };
  });
}

test('through the Gamepad API, Use WebHID moves the racing test to WebHID, where the pad steers by its turn @games', async ({
  page
}) => {
  test.slow();
  await fakeWebHid(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-webhid', 'live');
  await page.evaluate(() =>
    (window as unknown as { gamepad: { connect(): void } }).gamepad.connect()
  );
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Racing', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Racing test' });
  const note = dialog.locator('[data-source-note]');
  const line = note.locator('[data-reading="gamepad"], [data-reading="webhid"]');
  await expect(line).toHaveText(/ through the Gamepad API, /);
  await expect(dialog.locator('[data-action="steer"]')).toHaveText('Steer Left stick');

  // The picker approves the pad, which WebHID reads from its first report: the test follows it
  // there, where its turn steers, and focus, which was on Use WebHID, moves to the card's words,
  // which now name WebHID alone.
  await note.getByRole('button', { name: 'Use WebHID' }).click();
  await expect(line).toHaveText('Reading Sony DualSense through WebHID.');
  await expect(dialog.locator('[data-action="steer"]')).toHaveText('Steer Turn the controller');
  await expect(note.getByRole('button')).toHaveCount(0);
  await expect(line).toBeFocused();
  await expect(dialog.locator('[data-racing-settings] [data-lock]')).toBeEnabled();
  // Lying flat, it steers straight ahead.
  await expect(dialog.locator('[data-hud] [data-steer]')).toHaveAttribute('data-steer', '0.00');
  await expect(dialog.locator('[data-hud] [data-wheel]')).toHaveAttribute('data-wheel', '0');
  // Turned 30° to the left, at full lock's 90°, it steers a third of the way left, and the wheel
  // turns as the pad does.
  await page.evaluate(() =>
    (window as unknown as { wheel: { turn(degrees: number): void } }).wheel.turn(30)
  );
  await expect(dialog.locator('[data-hud] [data-steer]')).toHaveAttribute('data-steer', '0.33');
  await expect(dialog.locator('[data-hud] [data-wheel]')).toHaveAttribute('data-wheel', '30');
});

for (const [game, title] of [
  ['Fighting game', 'Fighting-game test'],
  ["Shoot 'em up", "Shoot 'em up test"]
]) {
  test(`through the Gamepad API, the ${title.toLowerCase()} offers WebHID at its top, and follows the pad there @games`, async ({
    page
  }) => {
    await fakeWebHid(page);
    await page.goto('/');
    await expect(page.locator('footer.status')).toHaveAttribute('data-webhid', 'live');
    await page.evaluate(() =>
      (window as unknown as { gamepad: { connect(): void } }).gamepad.connect()
    );
    await expect(page.locator('.live-pad')).toBeVisible();
    await page.getByRole('button', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: game, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: title });
    const note = dialog.locator('[data-source-note]');
    const line = note.locator('[data-reading="gamepad"], [data-reading="webhid"]');
    await expect(line).toHaveText(
      'Reading Sony DualSense through the Gamepad API, which reads it once a frame, so a quick input can be missed. WebHID reads every input.'
    );

    // The picker approves the pad: the game follows it to WebHID's reading, Use WebHID goes, and
    // focus, which was on it, moves to the card's words, which now name WebHID alone.
    await note.getByRole('button', { name: 'Use WebHID' }).click();
    await expect(line).toHaveText('Reading Sony DualSense through WebHID.');
    await expect(note.getByRole('button')).toHaveCount(0);
    await expect(line).toBeFocused();
  });
}

test('where the browser has no WebHID, Use WebHID in a game says where it runs, and goes back to the game @games', async ({
  page
}) => {
  await fakeWebHid(page);
  await page.addInitScript(() => {
    delete (Navigator.prototype as { hid?: unknown }).hid;
  });
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() =>
    (window as unknown as { gamepad: { connect(): void } }).gamepad.connect()
  );
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'First-person shooter', exact: true }).click();
  const game = page.getByRole('dialog', { name: 'First-person shooter test' });
  const note = game.locator('[data-source-note]');
  await expect(note.locator('p')).toHaveText(
    'Reading Sony DualSense through the Gamepad API, which reads it once a frame, so a quick input can be missed. WebHID reads every input.'
  );

  // As the pad's WebHID segment does here, Use WebHID opens the dialog that says where WebHID
  // runs, and closing it goes back to the game, still through the Gamepad API.
  const useWebHid = note.getByRole('button', { name: 'Use WebHID' });
  await expect(useWebHid).toHaveAttribute('aria-haspopup', 'dialog');
  await useWebHid.click();
  const webhid = page.getByRole('dialog', { name: 'WebHID' });
  await expect(webhid).toContainText('Open PadBench in Chrome or Edge on a computer');
  await webhid.getByRole('button', { name: 'Close' }).click();
  await expect(webhid).toBeHidden();
  await expect(game).toBeVisible();
  await expect(note.locator('[data-reading="gamepad"]')).toBeVisible();
});
