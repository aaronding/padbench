import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// A Switch 2 Pro Controller, which sends nothing through WebHID until requests written through
// WebUSB set it up (docs/plan.md, The Switch 2 Pro Controller): added through "+", its stage says
// so, Set it up opens WebUSB's picker for the model, and WebHID's reader sets it up, after which
// its reports reach the tester, which draws it and reads its controls, and Copy details says how
// the setup went. WebHID and WebUSB are faked in the page, and workers taken away, since a worker
// would see the browser's own: the page then reads with the same code, as it does in a browser
// whose workers lack WebHID.

const { requests } = JSON.parse(
  readFileSync(new URL('../../shared/fixtures/hid/switch2-setup.json', import.meta.url), 'utf8')
) as { requests: string[] };

interface FakeSwitch2 {
  /** The filters each WebUSB picker was opened with. */
  usbFilters: Record<string, number>[][];
  /** The requests written to the pad through WebUSB, in hexadecimal. */
  written: string[];
  /** Whether the next WebUSB picker is cancelled, and whether claiming the pad's second interface
   * fails, as where Windows gave it no WinUSB or Steam holds it. */
  cancel: boolean;
  refuseClaim: boolean;
  /** The button bytes its reports carry, 4 to 7 of report 0x05. */
  buttons: number[];
  /** The output reports written to it through WebHID, each its id and bytes in hexadecimal. */
  sent: [number, string][];
}

type Fakes = { fakeSwitch2: FakeSwitch2; approvedBefore?: boolean };

/** Fakes the pad through WebHID and WebUSB, approved in neither, or in both where a test says so
 * before the page loads, as on a visit after one that approved it. Its HID interface reports 0x05
 * every 4 ms once the command that starts its reports is written through WebUSB, after its other
 * requests, each answered 2 ms after it as a genuine pad answers it, its memory blank: its sticks
 * at their centres, and its buttons as the test holds them. The Gamepad API lists no pad, as
 * Chrome's lists none before the pad is set up. */
async function fakeSwitch2(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const fakes = window as unknown as Fakes;
    const state: FakeSwitch2 = {
      usbFilters: [],
      written: [],
      cancel: false,
      refuseClaim: false,
      buttons: [0, 0, 0, 0],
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
       * buttons, and from byte 10 each stick at 2048 either way, two 12-bit values in three
       * bytes. */
      start() {
        this.reporting ??= setInterval(() => {
          if (!this.opened) return;
          const bytes = new Uint8Array(63);
          new DataView(bytes.buffer).setUint32(0, this.counter++, true);
          bytes.set(state.buttons, 4);
          bytes.set([0x00, 0x08, 0x80, 0x00, 0x08, 0x80], 10);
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
        const reply =
          data[0] === 0x02
            ? [...header, 0x40, 0, 0, 0, ...data.subarray(12, 16), ...Array(64).fill(0xff)]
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
    const usbApproved: UsbPad[] = fakes.approvedBefore ? [usbPad] : [];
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
  sent: () => page.evaluate(() => (window as unknown as Fakes).fakeSwitch2.sent),
  set: (change: Partial<Pick<FakeSwitch2, 'cancel' | 'refuseClaim' | 'buttons'>>) =>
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

test('Vibrate plays the vibration test on its actuators through report 0x02, as SDL rumbles it', async ({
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
  // Each actuator's five bytes, the left's after the report's first byte and the right's after its
  // seventeenth: the left alone at 0.8, then the right alone, then both, at rest between and after.
  const steps = async () => {
    const actuators = (await pad.sent())
      .filter(([id]) => id === 0x02)
      .map(([, hex]) => `${hex.slice(2, 12)} ${hex.slice(34, 44)}`);
    return actuators.filter((step, i) => step !== actuators[i - 1]);
  };
  const [moving, resting] = ['87a925915a', '8701201100'];
  await expect
    .poll(steps)
    .toEqual([
      `${moving} ${resting}`,
      `${resting} ${resting}`,
      `${resting} ${moving}`,
      `${resting} ${resting}`,
      `${moving} ${moving}`,
      `${resting} ${resting}`
    ]);
});
