import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// A Switch 2 Pro Controller, which sends nothing through WebHID until requests written through
// WebUSB set it up (docs/plan.md, The Switch 2 Pro Controller): added through "+", its stage says
// so, Set it up opens WebUSB's picker for the model, and WebHID's reader sets it up, after which
// its reports reach the tester, which draws it and reads its controls, its sticks against the
// calibration the setup read, or as estimates where it read none, and Copy details says how the
// setup went; and Nintendo's stage, whose light card sets its player lights through WebUSB and
// whose motor test plays its actuators by strength alone. WebHID and WebUSB are faked in the page,
// and workers taken away, since a worker would see the browser's own: the page then reads with the
// same code, as it does in a browser whose workers lack WebHID.

const { requests, cases } = JSON.parse(
  readFileSync(new URL('../../shared/fixtures/hid/switch2-setup.json', import.meta.url), 'utf8')
) as { requests: string[]; cases: { pad: { memory?: Record<string, string> } }[] };

interface FakeSwitch2 {
  /** The filters each WebUSB picker was opened with. */
  usbFilters: Record<string, number>[][];
  /** The requests written to the pad through WebUSB, in hexadecimal. */
  written: string[];
  /** Whether the next WebUSB picker is cancelled, and whether claiming the pad's second interface
   * fails, as where Windows gave it no WinUSB or Steam holds it; and how many times it was asked
   * for, refused or not. */
  cancel: boolean;
  refuseClaim: boolean;
  claims: number;
  /** The button bytes its reports carry, 4 to 7 of report 0x05. */
  buttons: number[];
  /** Its sticks' 12-bit values its reports carry, leftx, lefty, rightx and righty. */
  sticks: number[];
  /** The output reports written to it through WebHID, each its id and bytes in hexadecimal. */
  sent: [number, string][];
}

type Fakes = {
  fakeSwitch2: FakeSwitch2;
  approvedBefore?: boolean;
  usbApprovedBefore?: boolean;
  reportingBefore?: boolean;
  memoryBefore?: Record<string, string>;
};

/** Fakes the pad through WebHID and WebUSB, approved in neither, or in both where a test says so
 * before the page loads, as on a visit after one that approved it, or through WebHID alone where it
 * says WebUSB did not. Its HID interface reports 0x05
 * every 4 ms once the command that starts its reports is written through WebUSB, after its other
 * requests, each answered 2 ms after it as a genuine pad answers it, or from the moment WebHID
 * opens it where a test says something set it up before; its sticks at the middle of their 12
 * bits, and its buttons as the test holds them. Its memory is blank, but for bytes a test gives
 * before the page loads, each from an address on, both in hexadecimal, as
 * shared/fixtures/hid/switch2-setup.json gives a pad's. The Gamepad API lists no pad, as Chrome's
 * lists none before the pad is set up. */
async function fakeSwitch2(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const fakes = window as unknown as Fakes;
    const state: FakeSwitch2 = {
      usbFilters: [],
      written: [],
      cancel: false,
      refuseClaim: false,
      claims: 0,
      buttons: [0, 0, 0, 0],
      sticks: [2048, 2048, 2048, 2048],
      sent: []
    };
    fakes.fakeSwitch2 = state;

    // Its HID interface, which WebHID on Windows names by the interface's own string.
    const report = (reportId: number) => ({
      reportId,
      items: [{ reportSize: 8, reportCount: 63 }]
    });
    class HidPad extends EventTarget {
      readonly vendorId = 0x057e;
      readonly productId = 0x2069;
      readonly productName = 'If_Hid';
      readonly collections = [
        { usagePage: 1, usage: 5, inputReports: [report(5), report(9)], outputReports: [report(2)] }
      ];
      opened = false;
      reporting: ReturnType<typeof setInterval> | undefined;
      counter = 0;
      async open() {
        this.opened = true;
        if (fakes.reportingBefore) this.start();
      }
      async close() {
        this.opened = false;
      }
      async forget() {}
      async receiveFeatureReport() {
        return new DataView(new ArrayBuffer(0));
      }
      async sendReport(reportId: number, data: BufferSource) {
        const bytes = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        state.sent.push([
          reportId,
          Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
        ]);
      }
      /** Reports from now on, as a pad set up does: report 0x05, its counter first, then its
       * buttons, and from byte 10 its sticks, each two 12-bit values in three bytes. */
      start() {
        this.reporting ??= setInterval(() => {
          if (!this.opened) return;
          const bytes = new Uint8Array(63);
          new DataView(bytes.buffer).setUint32(0, this.counter++, true);
          bytes.set(state.buttons, 4);
          state.sticks.forEach((value, i) => {
            const at = 10 + Math.floor(i / 2) * 3;
            if (i % 2 === 0) {
              bytes[at] = value & 0xff;
              bytes[at + 1] |= value >> 8;
            } else {
              bytes[at + 1] |= (value & 0x0f) << 4;
              bytes[at + 2] = value >> 4;
            }
          });
          const event = new Event('inputreport');
          Object.defineProperties(event, {
            device: { value: this },
            reportId: { value: 0x05 },
            data: { value: new DataView(bytes.buffer) }
          });
          this.dispatchEvent(event);
        }, 4);
      }
    }
    const hidPad = new HidPad();
    const hidApproved: HidPad[] = fakes.approvedBefore ? [hidPad] : [];
    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [...hidApproved],
      // "+" lists every gamepad collection, its among them; the fake user approves it.
      requestDevice: async ({ filters }: { filters: Record<string, number>[] }) => {
        if (!filters.some((f) => f.usagePage === 1 && f.usage === 5)) return [];
        if (!hidApproved.includes(hidPad)) hidApproved.push(hidPad);
        return [hidPad];
      }
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [null, null, null, null]
    });

    // Its memory: 0xFF but where a test gives bytes.
    const memory = new Map<number, number>();
    for (const [address, bytes] of Object.entries(fakes.memoryBefore ?? {})) {
      for (let i = 0; i < bytes.length / 2; i++) {
        memory.set(parseInt(address, 16) + i, parseInt(bytes.slice(2 * i, 2 * i + 2), 16));
      }
    }

    // Its second interface, a vendor class with two bulk endpoints numbered 2, through WebUSB.
    type Waiting = { resolve: (result: unknown) => void; reject: (error: unknown) => void };
    const aborted = () => new DOMException('The transfer was cancelled.', 'AbortError');
    const endpoint = (direction: string) => ({
      endpointNumber: 2,
      direction,
      type: 'bulk',
      packetSize: 64
    });
    class UsbPad {
      readonly vendorId = 0x057e;
      readonly productId = 0x2069;
      readonly productName = 'Switch 2 Pro Controller';
      readonly configuration = {
        configurationValue: 1,
        interfaces: [
          { interfaceNumber: 0, claimed: false, alternate: { interfaceClass: 3, endpoints: [] } },
          {
            interfaceNumber: 1,
            claimed: false,
            alternate: { interfaceClass: 0xff, endpoints: [endpoint('out'), endpoint('in')] }
          }
        ]
      };
      opened = false;
      claimed = false;
      readonly queue: Uint8Array[] = [];
      readonly waiting: Waiting[] = [];
      async open() {
        this.opened = true;
      }
      async close() {
        this.opened = false;
        this.claimed = false;
        for (const { reject } of this.waiting.splice(0)) reject(aborted());
      }
      async selectConfiguration() {}
      async claimInterface(n: number) {
        state.claims++;
        if (state.refuseClaim || n !== 1) {
          throw new DOMException('Unable to claim interface.', 'NetworkError');
        }
        this.claimed = true;
      }
      async releaseInterface() {
        this.claimed = false;
      }
      async transferOut(_: number, data: Uint8Array) {
        if (!this.claimed)
          throw new DOMException('The device must be opened first.', 'InvalidStateError');
        state.written.push(Array.from(data, (b) => b.toString(16).padStart(2, '0')).join(''));
        const header = [data[0], 0x01, data[2], data[3], 0x00, 0xf8, 0x00, 0x00];
        /** A read's 64 bytes, from the address at 12 in its request. */
        const read = () => {
          const address = new DataView(data.buffer, data.byteOffset).getUint32(12, true);
          return Array.from({ length: 64 }, (_, i) => memory.get(address + i) ?? 0xff);
        };
        const reply =
          data[0] === 0x02
            ? [...header, 0x40, 0, 0, 0, ...data.subarray(12, 16), ...read()]
            : [...header, 0, 0, 0, 0];
        setTimeout(() => {
          for (let i = 0; i < reply.length; i += 64) this.send(reply.slice(i, i + 64));
          if (data[0] === 0x03 && data[3] === 0x0d) hidPad.start();
        }, 2);
        return { bytesWritten: data.length, status: 'ok' };
      }
      transferIn() {
        if (!this.claimed) return Promise.reject(aborted());
        const next = this.queue.shift();
        if (next) return Promise.resolve({ status: 'ok', data: new DataView(next.buffer) });
        return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
      }
      send(bytes: number[]) {
        const data = Uint8Array.from(bytes);
        const waiting = this.waiting.shift();
        if (waiting) waiting.resolve({ status: 'ok', data: new DataView(data.buffer) });
        else this.queue.push(data);
      }
    }
    const usbPad = new UsbPad();
    const usbApproved: UsbPad[] = (fakes.usbApprovedBefore ?? fakes.approvedBefore) ? [usbPad] : [];
    const usb = Object.assign(new EventTarget(), {
      getDevices: async () => [...usbApproved],
      requestDevice: async ({ filters }: { filters: Record<string, number>[] }) => {
        state.usbFilters.push(filters);
        if (state.cancel) {
          state.cancel = false;
          throw new DOMException('No device selected.', 'NotFoundError');
        }
        if (!usbApproved.includes(usbPad)) usbApproved.push(usbPad);
        return usbPad;
      }
    });
    Object.defineProperty(Navigator.prototype, 'usb', { configurable: true, get: () => usb });
  });
}

const fake = (page: Page) => ({
  usbFilters: () => page.evaluate(() => (window as unknown as Fakes).fakeSwitch2.usbFilters),
  written: () => page.evaluate(() => (window as unknown as Fakes).fakeSwitch2.written),
  claims: () => page.evaluate(() => (window as unknown as Fakes).fakeSwitch2.claims),
  sent: () => page.evaluate(() => (window as unknown as Fakes).fakeSwitch2.sent),
  set: (change: Partial<Pick<FakeSwitch2, 'cancel' | 'refuseClaim' | 'buttons' | 'sticks'>>) =>
    page.evaluate(
      (change) => Object.assign((window as unknown as Fakes).fakeSwitch2, change),
      change
    )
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

/** What Copy details, in the pad's Controller tab, puts on the clipboard. */
async function copied(page: Page): Promise<string> {
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const section = page.locator('article.controller [data-send]');
  await section.getByRole('button', { name: 'Copy details' }).click();
  await expect(section.getByRole('button', { name: 'Copied' })).toBeVisible();
  return (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
}

const setup = (page: Page) => page.locator('#stage [data-setup]');
/** Pushes the left stick to its right end, then once the Sticks card has seen it, lets it go
 * back to the middle of its 12 bits: a release, where the card measures its drift. */
async function release(page: Page, pad: ReturnType<typeof fake>): Promise<void> {
  await pad.set({ sticks: [4000, 2048, 2048, 2048] });
  const x = page.locator('#stage [data-tile="sticks"] [data-reading="left"] [data-x]');
  await expect(x).not.toHaveText('0.00');
  await pad.set({ sticks: [2048, 2048, 2048, 2048] });
}

/** A stick's drift in the Sticks card, and the note under its sticks. */
const drift = (page: Page, side: 'left' | 'right') =>
  page.locator(
    `#stage [data-tile="sticks"] [data-figure="drift"][data-side="${side}"] [data-drift]`
  );
const sticksNote = (page: Page) => page.locator('#stage [data-tile="sticks"] [data-sticks-note]');
const undecoded = (page: Page) => page.locator('#stage p.message');
/** The pad's drawing, once it reads controls. */
const drawn = (page: Page, selector: string) => page.locator(`.live-pad ${selector}`);

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test('a Switch 2 Pro Controller added through "+" is set up through WebUSB, and read once its reports come', async ({
  page
}) => {
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  // Named by its record, by its ids; silent, its stage says why in place of a drawing.
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText(
    'Nintendo Switch 2 Pro Controller'
  );
  await expect(setup(page)).toHaveAttribute('data-setup', 'approval');
  await expect(setup(page)).toContainText(
    'This controller sends nothing until it is set up. PadBench sets it up through WebUSB'
  );
  await expect(undecoded(page)).toHaveCount(0);

  // WebUSB's picker, for the model alone, then SDL's requests in SDL's order.
  await setup(page).getByRole('button', { name: 'Set it up' }).click();
  expect(await pad.usbFilters()).toEqual([[{ vendorId: 0x057e, productId: 0x2069 }]]);
  await expect.poll(pad.written).toEqual(requests);

  // Its reports come: the stage draws it in place of the setup, and reads it, B pressed lighting
  // its drawing's B; and the Controller tab counts them.
  await expect(setup(page)).toHaveCount(0);
  await expect(undecoded(page)).toHaveCount(0);
  await expect(drawn(page, '[data-control="south"]')).not.toHaveClass(/pressed/);
  await pad.set({ buttons: [0x04, 0, 0, 0] });
  await expect(drawn(page, '[data-control="south"]')).toHaveClass(/pressed/);
  // Drawn as itself: C low in the middle, and GL and GR on the tabs below the grips, as the pad
  // prints them.
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-skin', 'switch-2-pro');
  await expect(drawn(page, '[data-control="misc2"]')).toHaveText('C');
  await expect(drawn(page, '[data-control="left_paddle1"]')).toHaveText('GL');
  await expect(drawn(page, '[data-control="right_paddle1"]')).toHaveText('GR');
  await pad.set({ buttons: [0, 0x40, 0, 0] });
  await expect(drawn(page, '[data-control="misc2"]')).toHaveClass(/pressed/);
  await pad.set({ buttons: [0, 0, 0, 0] });
  const details = await copied(page);
  await expect(page.locator('article.controller [data-rate]')).toHaveText(/\d Hz$/);
  expect(details).toContain(
    'Setup through WebUSB: reports came after 0x03 0x0D; 17 of 17 requests answered'
  );
  // And what WebHID reported of it, as its Raw tab lists it: its interface's name, its collection
  // whole, and what it reads of its touchpad, motion and battery through report 0x05.
  expect(details).toContain('Product name: "If_Hid"\n');
  expect(details).toContain(
    'Collections: [{"usagePage":1,"usage":5,"inputReports":[[5,63],[9,63]],"items":[{"reportId":5,'
  );
  expect(details).toContain('Touchpad: Not read through this source\n');
  expect(details).toContain('Motion: Uncalibrated, so values are approximate\n');
  expect(details).toContain('Battery: Not read through this source\n');
});

test('a setup that cannot reach the pad says so, and Try again sets it up with no picker', async ({
  page
}) => {
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await add(page);
  // A cancelled picker leaves it waiting.
  await pad.set({ cancel: true });
  await setup(page).getByRole('button', { name: 'Set it up' }).click();
  await expect.poll(async () => (await pad.usbFilters()).length).toBe(1);
  await expect(setup(page)).toHaveAttribute('data-setup', 'approval');

  // Approved, but its second interface cannot be claimed.
  await pad.set({ refuseClaim: true });
  await setup(page).getByRole('button', { name: 'Set it up' }).click();
  await expect(setup(page)).toHaveAttribute('data-setup', 'failed');
  await expect(setup(page)).toContainText("PadBench couldn't reach it through WebUSB.");
  expect(await pad.written()).toEqual([]);
  expect(await copied(page)).toContain(
    'Setup through WebUSB: claimInterface(1) failed: NetworkError: Unable to claim interface.'
  );

  // Once whatever held it lets go, Try again sets it up, through the pad already approved, and a
  // keyboard user is taken to the pad's name as the button goes.
  await pad.set({ refuseClaim: false });
  await setup(page).getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await expect(page.locator('#stage [data-pad-name] .name')).toBeFocused();
  expect(await pad.usbFilters()).toHaveLength(2);
  expect(await pad.written()).toEqual(requests);
});

test('a Switch 2 Pro Controller approved on an earlier visit is set up by itself', async ({
  page
}) => {
  await page.addInitScript(() => ((window as unknown as Fakes).approvedBefore = true));
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  expect(await pad.usbFilters()).toEqual([]);
  expect(await pad.written()).toEqual(requests);
});

test("a Switch 2 Pro Controller's sticks are measured against the calibration its setup reads", async ({
  page
}) => {
  // A genuine pad's factory calibrations, as ndeadly's notes give them, its centres off the
  // middle of the 12 bits, where the fake rests its sticks.
  await page.addInitScript((memory) => {
    const fakes = window as unknown as Fakes;
    fakes.approvedBefore = true;
    fakes.memoryBefore = memory;
  }, cases[0].pad.memory!);
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  // So the left stick's drift, once let go, is measured from its own centre: a figure, with no
  // note.
  await release(page, pad);
  await expect(drift(page, 'left')).toHaveText(/^\d+(\.\d)?%$/);
  await expect(sticksNote(page)).toHaveCount(0);
});

test('a Switch 2 Pro Controller set up before it was opened has its memory read alone, for its sticks', async ({
  page
}) => {
  // Reporting as WebHID opens it, as after a reload, it needs no setup; WebUSB approved it on an
  // earlier visit, and it is the one pad of the model, so it is written the setup's reads alone,
  // which give its sticks' calibration.
  await page.addInitScript((memory) => {
    const fakes = window as unknown as Fakes;
    fakes.approvedBefore = true;
    fakes.reportingBefore = true;
    fakes.memoryBefore = memory;
  }, cases[0].pad.memory!);
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await expect.poll(pad.written).toEqual(requests.filter((request) => request.startsWith('02')));
  // So its sticks are measured against its calibration, with no note, once it has come.
  await expect(sticksNote(page)).toHaveCount(0);
  await release(page, pad);
  await expect(drift(page, 'left')).toHaveText(/^\d+(\.\d)?%$/);
  const details = await copied(page);
  expect(details).toContain(
    'Setup through WebUSB: none needed, it was sending reports; its memory read, 7 of 7 requests ' +
      'answered'
  );
  expect(details).toContain('Stick calibration: read from the pad\n');
  await expect(page.locator('article.controller [data-calibration]')).toHaveText(
    'Read from the pad'
  );
});

test('a Switch 2 Pro Controller set up before it was opened, and not approved through WebUSB, reads as estimates until WebUSB is allowed', async ({
  page
}) => {
  // Reporting as WebHID opens it, it needs no setup, and with no pad approved through WebUSB
  // nothing reads its memory, so its sticks take the default range, assumed, and its lights cannot
  // be set: the Sticks card and the light card each offer WebUSB's approval.
  await page.addInitScript((memory) => {
    const fakes = window as unknown as Fakes;
    fakes.approvedBefore = true;
    fakes.usbApprovedBefore = false;
    fakes.reportingBefore = true;
    fakes.memoryBefore = memory;
  }, cases[0].pad.memory!);
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await release(page, pad);
  await expect(drift(page, 'left')).toHaveText('≈0%');
  await expect(sticksNote(page)).toContainText(
    "≈ Estimates: PadBench reads this pad's calibration through WebUSB, which the browser asks " +
      'you to allow.'
  );
  await expect(
    sticksNote(page).getByRole('button', { name: 'Allow through WebUSB' })
  ).toBeVisible();
  expect(await pad.written()).toEqual([]);
  const details = await copied(page);
  expect(details).toContain('Setup through WebUSB: none needed, it was sending reports\n');
  expect(details).toContain("Stick calibration: none read, so the sticks' figures are estimates\n");
  const calibration = page.locator('article.controller [data-calibration]');
  await expect(calibration).toHaveText("None read, so the sticks' figures are estimates");
  const tools = page.locator('#stage .pad-tools');
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  const panel = page.locator('[data-light-panel="switch-2-pro"]');
  await expect(panel.locator('[data-light-reach]')).toHaveText(
    "PadBench sets this pad's lights through WebUSB, which the browser asks you to allow."
  );

  // Allowed from the light card: WebUSB's picker for the model, then the reads alone, which give
  // its sticks' calibration and let its lights be set.
  await panel.getByRole('button', { name: 'Allow through WebUSB' }).click();
  expect(await pad.usbFilters()).toEqual([[{ vendorId: 0x057e, productId: 0x2069 }]]);
  await expect.poll(pad.written).toEqual(requests.filter((request) => request.startsWith('02')));
  await expect(sticksNote(page)).toHaveCount(0);
  await expect(calibration).toHaveText('Read from the pad');
  const first = panel.getByRole('button', { name: 'Player 1', exact: true });
  await first.click();
  await expect
    .poll(async () => (await pad.written()).at(-1))
    .toBe('09910007000800000100000000000000');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
});

test('a Switch 2 Pro Controller set up already whose memory cannot be read says so after a second try, and Try again reads it', async ({
  page
}) => {
  // Reporting as WebHID opens it, and approved through WebUSB, but its second interface held by
  // something else: its reads are refused, written once more a second later, refused again, and
  // only then is the failure said, in the Sticks card's note and the light card.
  await page.addInitScript((memory) => {
    const fakes = window as unknown as Fakes;
    fakes.approvedBefore = true;
    fakes.reportingBefore = true;
    fakes.memoryBefore = memory;
  }, cases[0].pad.memory!);
  await fakeSwitch2(page);
  await page.addInitScript(() => {
    (window as unknown as Fakes).fakeSwitch2.refuseClaim = true;
  });
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await expect(sticksNote(page)).toContainText(
    "≈ Estimates: PadBench couldn't read this pad's calibration through WebUSB. Another program, " +
      'such as Steam, may be holding it.'
  );
  expect(await pad.claims()).toBe(2);
  expect(await copied(page)).toContain(
    'Setup through WebUSB: none needed, it was sending reports; reading its memory, ' +
      'claimInterface(1) failed: NetworkError: Unable to claim interface.'
  );
  const tools = page.locator('#stage .pad-tools');
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  const panel = page.locator('[data-light-panel="switch-2-pro"]');
  await expect(panel.locator('[data-light-reach]')).toHaveText(
    "PadBench couldn't reach this pad through WebUSB to set its lights. Another program, such " +
      'as Steam, may be holding it.'
  );

  // Let go, and tried again from the note, with no picker: read, and its lights in reach.
  await pad.set({ refuseClaim: false });
  await sticksNote(page).getByRole('button', { name: 'Try again' }).click();
  await expect.poll(pad.written).toEqual(requests.filter((request) => request.startsWith('02')));
  await expect(sticksNote(page)).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Player 1', exact: true })).toBeVisible();
  expect(await pad.usbFilters()).toEqual([]);
});

test("Nintendo's motor test plays its actuators by strength alone through report 0x02, and says why", async ({
  page
}) => {
  await page.addInitScript(() => ((window as unknown as Fakes).approvedBefore = true));
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  await page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Vibrate', exact: true })
    .click();
  // One card, a row for each actuator, and in the frequency's place why there is none.
  const motors = page.locator('[data-motor-test]');
  await expect(motors.locator('[data-strengths-alone]')).toHaveText(
    "PadBench plays this pad's actuators by their strength alone, since how the pad sets their " +
      'frequencies is not yet known.'
  );
  await expect(motors.locator('[data-frequency-slider]')).toHaveCount(0);
  // Each actuator's five bytes, the left's after the report's first byte and the right's after its
  // seventeenth: the left at half the most, as SDL scales it, the right at rest; then both at rest
  // once it stops.
  const actuators = async () =>
    (await pad.sent())
      .filter(([id]) => id === 0x02)
      .map(([, hex]) => `${hex.slice(2, 12)} ${hex.slice(34, 44)}`);
  const [half, resting] = ['878d23d138', '8701201100'];
  const left = motors.locator('[data-motor-row="left"]');
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await actuators())[0]).toBe(`${half} ${resting}`);
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await actuators()).at(-1)).toBe(`${resting} ${resting}`);
});

test("Nintendo's light card sets its player lights through WebUSB, though the pad cannot report them", async ({
  page
}) => {
  await page.addInitScript(() => ((window as unknown as Fakes).approvedBefore = true));
  await fakeSwitch2(page);
  const pad = fake(page);
  await open(page);
  await expect(drawn(page, '[data-control="south"]')).toBeVisible();
  const tools = page.locator('#stage .pad-tools');
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  const panel = page.locator('[data-light-panel="switch-2-pro"]');
  // Its player lights alone, since its Home button has no light; none pressed, since the pad
  // cannot say what they show.
  await expect(panel.locator('[data-reported]')).toHaveText('The pad cannot report them');
  await expect(panel.locator('[data-home], [data-home-reported]')).toHaveCount(0);
  await expect(panel.locator('[data-player-light][aria-pressed="true"]')).toHaveCount(0);

  // The second, by the setup's command alone, through WebUSB.
  const command = (lit: number) =>
    `0991000700080000${lit.toString(16).padStart(2, '0')}${'00'.repeat(7)}`;
  const since = async (from: number) => (await pad.written()).slice(from);
  const before = (await pad.written()).length;
  const second = panel.getByRole('button', { name: 'Player 2', exact: true });
  await second.click();
  await expect.poll(() => since(before)).toEqual([command(0b0010)]);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('.said')).toHaveText('');

  // The test counts them up from one to four, a second each, then puts back what PadBench set.
  const test = (await pad.written()).length;
  await panel.getByRole('button', { name: 'Test the player lights' }).click();
  await expect
    .poll(() => since(test), { timeout: 8000 })
    .toEqual([0b0001, 0b0011, 0b0111, 0b1111, 0b0010].map(command));

  // Closing the card leaves them as set, since the pad never said what they showed before.
  const close = (await pad.written()).length;
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(await since(close)).toEqual([]);

  // The Controller tab lists both, through the source reading the pad.
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
  const tab = page.locator('article.controller');
  await expect(tab.locator('[data-feature="light"]')).toHaveText('Player lights');
  await expect(tab.locator('[data-feature="vibrate"]')).toHaveText(
    'A linear actuator in each grip'
  );
});
