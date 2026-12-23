import { expect, test, type Locator, type Page } from '@playwright/test';

// The Steam Controller through WebHID (docs/plan.md, The Steam Controller): added through "+", by
// its ids, since it presents no gamepad; its link turns its mouse and keyboard off and its motion
// on as WebHID's reader opens it, and again every 3 seconds, after which its reports reach the
// tester, which names it, reads its controls, motion and touch sensors and labels its buttons as
// it prints them, and reads its battery from a report of its own. WebHID is faked in the page, and workers taken
// away, since a worker would see the browser's own: the page then reads with the same code, as it
// does in a browser whose workers lack WebHID.

interface FakeSteam {
  /** The feature reports and output reports written to it, each its id and bytes in hexadecimal,
   * the zeros after the last byte left out. */
  features: [number, string][];
  sent: [number, string][];
  /** The filters the picker was opened with. */
  filters: Record<string, number>[][];
  /** The buttons' 32 bits, and the sticks', triggers' and trackpads' values, its reports carry:
   * each trackpad's x, y and pressure, the left's then the right's. */
  buttons: number;
  sticks: number[];
  triggers: number[];
  pads: number[];
}

type Fakes = { fakeSteam: FakeSteam };

/** Fakes the pad over USB through WebHID, not yet approved: its vendor-defined collection, which
 * declares its state and battery reports, each at the 53 bytes a player's pad declared them at
 * through its Puck, its rumble and its settings. It sends nothing until its mouse and keyboard are
 * turned off, then report 0x42 every 4 ms, lying flat, and its battery, report 0x43, every 100 ms,
 * at 64% and discharging, each 53 bytes long, as that pad's were. Its motion stands still at
 * nothing until it is turned on, as that pad's stood still. The Gamepad API lists no pad, as a
 * browser's lists none for it. */
async function fakeSteam(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const fakes = window as unknown as Fakes;
    const state: FakeSteam = {
      features: [],
      sent: [],
      filters: [],
      buttons: 0,
      sticks: [0, 0, 0, 0],
      triggers: [0, 0],
      pads: [0, 0, 0, 0, 0, 0]
    };
    fakes.fakeSteam = state;
    const hex = (data: BufferSource) => {
      const bytes = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .replace(/(00)+$/, '');
    };
    const report = (reportId: number, bytes: number) => ({
      reportId,
      items: [{ reportSize: 8, reportCount: bytes }]
    });
    class SteamPad extends EventTarget {
      readonly vendorId = 0x28de;
      readonly productId = 0x1302;
      readonly productName = 'Steam Controller';
      readonly collections = [
        {
          usagePage: 0xff00,
          usage: 1,
          inputReports: [report(0x42, 53), report(0x43, 53), report(0x45, 53), report(0x47, 53)],
          outputReports: [report(0x80, 9)],
          featureReports: [report(0x01, 63)]
        }
      ];
      opened = false;
      reporting: ReturnType<typeof setInterval> | undefined;
      ticks = 0;
      /** Whether its motion is on, by setting 48 at its raw readings, 0x18. */
      motion = false;
      async open() {
        this.opened = true;
      }
      async close() {
        this.opened = false;
      }
      async forget() {}
      async receiveFeatureReport() {
        return new DataView(new ArrayBuffer(0));
      }
      async sendReport(reportId: number, data: BufferSource) {
        state.sent.push([reportId, hex(data)]);
      }
      async sendFeatureReport(reportId: number, data: BufferSource) {
        state.features.push([reportId, hex(data)]);
        // A message that sets settings: each its number and its 16-bit value.
        const bytes = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        if (reportId !== 0x01 || bytes[0] !== 0x87) return;
        for (let at = 2; at + 3 <= 2 + bytes[1]; at += 3) {
          const value = bytes[at + 1] | (bytes[at + 2] << 8);
          if (bytes[at] === 9 && value === 0) this.start();
          if (bytes[at] === 48) this.motion = value === 0x18;
        }
      }
      emit(reportId: number, data: DataView) {
        const event = new Event('inputreport');
        Object.defineProperties(event, {
          device: { value: this },
          reportId: { value: reportId },
          data: { value: data }
        });
        this.dispatchEvent(event);
      }
      /** Reports from now on, as a pad whose mouse and keyboard are off. */
      start() {
        this.reporting ??= setInterval(() => {
          if (!this.opened) return;
          const view = new DataView(new ArrayBuffer(53));
          view.setUint8(0, this.ticks & 0xff);
          view.setUint32(1, state.buttons >>> 0, true);
          state.triggers.forEach((v, i) => view.setInt16(5 + 2 * i, v, true));
          state.sticks.forEach((v, i) => view.setInt16(9 + 2 * i, v, true));
          state.pads.forEach((v, i) => view.setInt16(17 + 2 * i, v, true));
          // Lying flat: 1 g up its accelerometer's z, and its orientation level after the gyroscope.
          if (this.motion) {
            view.setUint32(29, this.ticks * 4000, true);
            view.setInt16(37, 16384, true);
            view.setInt16(45, 32767, true);
          }
          this.emit(0x42, view);
          if (this.ticks++ % 25 === 0) {
            const battery = new DataView(new ArrayBuffer(53));
            battery.setUint8(0, 1);
            battery.setUint8(1, 64);
            this.emit(0x43, battery);
          }
        }, 4);
      }
    }
    const pad = new SteamPad();
    const approved: SteamPad[] = [];
    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [...approved],
      // "+" lists it by its ids; the fake user approves it.
      requestDevice: async ({ filters }: { filters: Record<string, number>[] }) => {
        state.filters.push(filters);
        if (!filters.some((f) => f.vendorId === 0x28de && f.productId === 0x1302)) return [];
        if (!approved.includes(pad)) approved.push(pad);
        return [pad];
      }
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [null, null, null, null]
    });
  });
}

const fake = (page: Page) => ({
  features: () => page.evaluate(() => (window as unknown as Fakes).fakeSteam.features),
  sent: () => page.evaluate(() => (window as unknown as Fakes).fakeSteam.sent),
  set: (change: Partial<Pick<FakeSteam, 'buttons' | 'sticks' | 'triggers' | 'pads'>>) =>
    page.evaluate((change) => Object.assign((window as unknown as Fakes).fakeSteam, change), change)
});

/** Opens the tester, once the page reads pads and knows the models. */
async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-webhid', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
}

/** Adds the pad through "+", which opens WebHID's picker for any controller. */
async function add(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Add a controller through WebHID…' })
    .click();
}

/** Opens the Raw panel if it is hidden. */
async function openRaw(page: Page): Promise<void> {
  const details = page.locator('#details');
  if (!(await details.isVisible())) {
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
  }
  await expect(details).toBeVisible();
}

/** What Copy details, in the pad's Raw panel, puts on the clipboard. */
async function copied(page: Page): Promise<string> {
  await openRaw(page);
  const panel = page.locator('article.controller');
  await panel.getByRole('button', { name: 'Copy details' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  return (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
}

/** The pad's drawing, once it reads controls. */
const drawn = (page: Page, selector: string) => page.locator(`.live-pad ${selector}`);

/** The settings that turn its mouse and keyboard off and its motion on, as the fake records
 * them. */
const SETTINGS: [number, string] = [0x01, '87060900003018'];

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test('a Steam Controller added through "+" has its mouse and keyboard turned off, and is read', async ({
  page
}) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);

  // The settings go as the reader opens it; its reports follow, and it is named by its record.
  await expect.poll(pad.features).toEqual([SETTINGS]);
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Valve Steam Controller');

  // A pressed lights its drawing's A; Back, View, from the bit a player's pad set for View.
  await expect(drawn(page, '[data-control="south"]')).not.toHaveClass(/pressed/);
  await pad.set({ buttons: 0x1 });
  await expect(drawn(page, '[data-control="south"]')).toHaveClass(/pressed/);
  await pad.set({ buttons: 1 << 14 });
  await expect(drawn(page, '[data-control="back"]')).toHaveClass(/pressed/);

  // Its back buttons, drawn below the grips, labelled as it prints them, and pressed by their bits.
  await expect(drawn(page, '[data-control="left_paddle1"]')).toHaveText('L4');
  await expect(drawn(page, '[data-control="right_paddle2"]')).toHaveText('R5');
  await pad.set({ buttons: 1 << 17 });
  await expect(drawn(page, '[data-control="left_paddle1"]')).toHaveClass(/pressed/);
  await pad.set({ buttons: 0 });

  // Copy details says what WebHID reported of it, its motion and its battery, from report 0x43.
  const details = await copied(page);
  expect(details).toContain('Product name: "Steam Controller"\n');
  expect(details).toContain('"usagePage":65280');
  expect(details).toContain('Motion: Uncalibrated, so values are approximate\n');
  expect(details).toContain('Battery: Level 64 of 100, discharging\n');
});

test('a Steam Controller has its mouse and keyboard turned off again every 3 seconds', async ({
  page
}) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  await expect.poll(pad.features).toEqual([SETTINGS]);
  await expect.poll(pad.features, { timeout: 5_000 }).toEqual([SETTINGS, SETTINGS]);
});

test("a Steam Controller's motion, which its link turns on, reads 1 g up while it lies flat", async ({
  page
}) => {
  await fakeSteam(page);
  await open(page);
  await add(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await openRaw(page);
  // Its accelerometer's z, up from its face, as the DualSense's y, at 2 g full scale.
  const card = page.locator('article.controller');
  await expect(card.locator('[data-motion-accel] dd')).toHaveText(['0.00', '1.00', '0.00']);
});

test("a Steam Controller's touch sensors light its sticks' tops and its grips as they are touched, and its Raw tab names them", async ({
  page
}) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  const sensor = (id: string) => drawn(page, `[data-capsense="${id}"]`);
  await expect(sensor('left_stick')).toBeAttached();
  for (const id of ['left_stick', 'right_stick', 'left_grip', 'right_grip']) {
    await expect(sensor(id)).not.toHaveClass(/touched/);
  }
  // The left stick's top and the right grip, by their bits: each lights, and no button does.
  await pad.set({ buttons: 2 ** 24 + 2 ** 28 });
  await expect(sensor('left_stick')).toHaveClass(/touched/);
  await expect(sensor('right_grip')).toHaveClass(/touched/);
  await expect(sensor('right_stick')).not.toHaveClass(/touched/);
  await expect(sensor('left_grip')).not.toHaveClass(/touched/);
  await expect(drawn(page, '[data-control="left_stick"]')).not.toHaveClass(/pressed/);
  await openRaw(page);
  const named = page.locator('article.controller [data-capsense]');
  await expect(named.locator('.sensor')).toHaveText(['Left stick', 'Right grip']);
  // Let go.
  await pad.set({ buttons: 0 });
  await expect(named).toHaveText('None touched');
  await expect(sensor('left_stick')).not.toHaveClass(/touched/);
  expect(await copied(page)).toContain('Touch sensors: Read through this source\n');
});

test("a Steam Controller's touch sensors play back from its recording as they were touched", async ({
  page
}, info) => {
  // The debugging details shown, so Open recording is in the status bar.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await openRaw(page);
  await page
    .locator('article.controller')
    .getByRole('button', { name: 'Record', exact: true })
    .click();
  const notice = page.locator('[data-notice="recording"]');
  await expect(notice).toBeVisible();
  // The right stick's top touched, then the left grip with it.
  await pad.set({ buttons: 2 ** 20 });
  await expect(drawn(page, '[data-capsense="right_stick"]')).toHaveClass(/touched/);
  await pad.set({ buttons: 2 ** 20 + 2 ** 29 });
  await expect(drawn(page, '[data-capsense="left_grip"]')).toHaveClass(/touched/);
  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Stop and save' }).click();
  const file = await download;
  const path = info.outputPath(file.suggestedFilename());
  await file.saveAs(path);

  // Played back in a fresh page, with no pad, as it ended.
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(/has ended\.$/, {
    timeout: 10_000
  });
  await expect(drawn(page, '[data-capsense="right_stick"]')).toHaveClass(/touched/);
  await expect(drawn(page, '[data-capsense="left_grip"]')).toHaveClass(/touched/);
  await expect(drawn(page, '[data-capsense="left_stick"]')).not.toHaveClass(/touched/);
});

test("a Steam Controller's trackpads each show their finger in its Raw tab", async ({ page }) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await openRaw(page);
  const touch = page.locator('article.controller [data-touch]');
  await expect(touch).toHaveText('No finger');
  // A finger on each trackpad, by the touch bits, the left's at its top left and the right's a
  // little right of its middle and down: each trackpad's contact, by its own number.
  await pad.set({ buttons: (2 ** 25) | (2 ** 21), pads: [-32768, 32767, 900, 100, -200, 900] });
  const fingers = touch.locator('.contact');
  await expect(fingers).toHaveText(['Finger 0 at 0, 0', 'Finger 1 at 32868, 32967']);
  // The left lifted.
  await pad.set({ buttons: 2 ** 21 });
  await expect(fingers).toHaveText(['Finger 1 at 32868, 32967']);
});

test("a finger on each of a Steam Controller's trackpads shows on that trackpad in its drawing", async ({
  page
}) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  const left = drawn(page, '[data-fingers="touchpad"] [data-finger="0"]');
  const right = drawn(page, '[data-fingers="misc2"] [data-finger="0"]');
  await expect(left).toHaveAttribute('visibility', 'hidden');
  await expect(right).toHaveAttribute('visibility', 'hidden');
  // Where each tip is drawn on the page, its trackpad turned with it.
  const at = (finger: Locator) =>
    finger.locator('circle').evaluate((tip) => {
      const { x, y, width, height } = tip.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });
  const box = (control: string) =>
    drawn(page, `[data-control="${control}"] .cap`).evaluate((cap) => {
      const { left, top, right, bottom } = cap.getBoundingClientRect();
      return { left, top, right, bottom };
    });
  // The left's finger at its trackpad's top left and the right's at its middle, each inside the
  // trackpad that reads it.
  await pad.set({ buttons: (2 ** 25) | (2 ** 21), pads: [-32768, 32767, 900, 0, 0, 900] });
  await expect(left).toHaveAttribute('visibility', 'visible');
  await expect(right).toHaveAttribute('visibility', 'visible');
  for (const [finger, control] of [
    [left, 'touchpad'],
    [right, 'misc2']
  ] as const) {
    const tip = await at(finger);
    const pad = await box(control);
    expect(tip.x).toBeGreaterThan(pad.left);
    expect(tip.x).toBeLessThan(pad.right);
    expect(tip.y).toBeGreaterThan(pad.top);
    expect(tip.y).toBeLessThan(pad.bottom);
  }
  const corner = await at(left);
  const leftPad = await box('touchpad');
  expect(corner.x - leftPad.left).toBeLessThan((leftPad.right - leftPad.left) / 3);
  expect(corner.y - leftPad.top).toBeLessThan((leftPad.bottom - leftPad.top) / 3);
  const middle = await at(right);
  const rightPad = await box('misc2');
  expect(Math.abs(middle.x - (rightPad.left + rightPad.right) / 2)).toBeLessThan(4);
  expect(Math.abs(middle.y - (rightPad.top + rightPad.bottom) / 2)).toBeLessThan(4);
  // The left lifted, and the right's finger stays.
  await pad.set({ buttons: 2 ** 21 });
  await expect(left).toHaveAttribute('visibility', 'hidden');
  await expect(right).toHaveAttribute('visibility', 'visible');
});

test("Vibrate plays a Steam Controller's motors through report 0x80, each alone", async ({
  page
}) => {
  await fakeSteam(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  const left = page.locator('[data-motor-test] [data-motor-row="left"] [data-play]');
  const right = page.locator('[data-motor-test] [data-motor-row="right"] [data-play]');
  // Each motor at 50% strength (0x80 -> 0x8080), the left's speed after the report's third byte
  // and the right's after its sixth, then at rest once stopped.
  const played = async () =>
    (await pad.sent())
      .filter(([id]) => id === 0x80)
      .map(([, hex]) => hex)
      .filter((hex, i, all) => hex !== all[i - 1]);
  await left.click();
  await expect.poll(played, { timeout: 5_000 }).toEqual(['0000008080']);
  await left.click();
  await expect.poll(played, { timeout: 5_000 }).toEqual(['0000008080', '']);
  await right.click();
  await expect.poll(played, { timeout: 5_000 }).toEqual(['0000008080', '', '0000000000008080']);
  await right.click();
  await expect.poll(played, { timeout: 5_000 }).toEqual(['0000008080', '', '0000000000008080', '']);
});
