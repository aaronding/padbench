import { expect, test, type Page } from '@playwright/test';

// How a pad's Gamepad API and WebHID readings are linked, so one pad never shows twice and two
// pads of one model link by a press (docs/plan.md, WebHID: opt-in, pad by pad), against fakes that
// behave as Chrome does: the Gamepad API lists no pad until a button on one is pressed on the
// page, and then every connected pad at once, in slot order; WebHID has a device for each
// DualSense, all with the same ids, opened as the page loads where an earlier visit approved it;
// the picker approves whichever pad the test says; and a slot can hold the Bluetooth device
// Windows keeps for a pad, with its ids, which never changes. Pulling L2 tells the readings apart,
// by the tabs it lights: a trigger is an axis, so it links nothing.

interface PadConfig {
  name: string;
  /** The Gamepad API slots the pad is listed in. */
  slots: number[];
  /** Approved for WebHID on an earlier visit, so WebHID opens it as the page loads. */
  approved?: boolean;
}

interface Config {
  pads: PadConfig[];
  /** The Gamepad API's id for every pad, where it is not Chrome's on Windows, with the ids. */
  id?: string;
  /** Slots holding the Bluetooth device Windows keeps for a pad: listed holding the PS button it
   * was turned off with, and never changing. */
  kept?: number[];
}

interface Fakes {
  /** The pad the next picker approves, by name, or none to cancel it. */
  pickNext: string | undefined;
  /** The filters each picker was opened with. */
  pickers: unknown[][];
  /** A button pressed or let go on a pad: through WebHID at once, through the Gamepad API a
   * moment later, as Chrome polls it. */
  press(pad: string, button: number, down: boolean): void;
  /** A pad's L2 pulled to `value`, from 0 to 1. */
  pull(pad: string, value: number): void;
  /** Whether the page has read every change made so far through the Gamepad API, and the events
   * of the pads it lists have come. */
  caughtUp(): boolean;
}

/** A DualSense as Chrome on a Mac lists it, reading it through Apple's Game Controller framework:
 * by its name, with no ids. */
const MAC_ID = 'DualSense Wireless Controller (STANDARD GAMEPAD)';

const CROSS = 0;
const TRIANGLE = 3;

/** The filters for the DualSense's model alone. */
const MODEL = [{ vendorId: 0x054c, productId: 0x0ce6 }];

async function fake(page: Page, config: Config): Promise<void> {
  await page.addInitScript((config: Config) => {
    const ID =
      config.id ?? 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
    /** How much later the Gamepad API sees a change than WebHID, in milliseconds. */
    const LAG = 20;
    const PS = 16;
    /** The face buttons' bits in a DualSense report's eighth byte, by their standard index. */
    const BITS: Record<number, number> = { 0: 0x20, 1: 0x40, 2: 0x10, 3: 0x80 };
    const report = (id: number, bytes: number) => ({
      reportId: id,
      items: [{ reportSize: 8, reportCount: bytes }]
    });

    class FakeDevice extends EventTarget {
      opened = false;
      readonly vendorId = 0x054c;
      readonly productId = 0x0ce6;
      readonly productName = 'DualSense Wireless Controller';
      readonly collections = [
        { usagePage: 1, usage: 5, inputReports: [report(1, 63)], outputReports: [report(2, 47)] }
      ];
      async open() {
        this.opened = true;
      }
      async close() {
        this.opened = false;
      }
      async forget() {
        this.opened = false;
        approved.splice(approved.indexOf(this), 1);
      }
      async receiveFeatureReport() {
        return new DataView(new ArrayBuffer(41));
      }
      async sendReport() {}
    }

    type Slot = {
      id: string;
      index: number;
      connected: boolean;
      mapping: string;
      timestamp: number;
      axes: number[];
      buttons: { pressed: boolean; touched: boolean; value: number }[];
    };
    const button = (value: number) => ({ pressed: value > 0, touched: value > 0, value });
    const slotAt = (index: number, held: number[] = []): Slot => ({
      id: ID,
      index,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, (_, i) => button(held.includes(i) ? 1 : 0))
    });

    type Pad = { device: FakeDevice; slots: number[]; held: Set<number>; l2: number };
    const pads: Record<string, Pad> = {};
    const approved: FakeDevice[] = [];
    const slots: (Slot | null)[] = [null, null, null, null];
    for (const at of config.kept ?? []) slots[at] = slotAt(at, [PS]);
    /** A pad's USB report: sticks centred, L2 as pulled, the hat centred and the face buttons
     * held. */
    const body = (pad: Pad) => {
      const bytes = new Array<number>(63).fill(0);
      bytes.splice(0, 5, 128, 128, 128, 128, Math.round(pad.l2 * 255));
      bytes[7] = 0x08;
      for (const held of pad.held) bytes[7] |= BITS[held] ?? 0;
      return bytes;
    };
    const send = (pad: Pad) => {
      if (!pad.device.opened) return;
      const event = new Event('inputreport');
      Object.defineProperties(event, {
        device: { value: pad.device },
        reportId: { value: 1 },
        data: { value: new DataView(Uint8Array.from(body(pad)).buffer) }
      });
      pad.device.dispatchEvent(event);
    };
    for (const { name, slots: at, approved: before } of config.pads) {
      const pad: Pad = { device: new FakeDevice(), slots: at, held: new Set(), l2: 0 };
      pads[name] = pad;
      for (const index of at) slots[index] = slotAt(index);
      if (before) approved.push(pad.device);
      // A DualSense reports all the time, even at rest.
      setInterval(() => send(pad), 4);
    }

    /** Lists every connected pad at once, in slot order, as Chrome does at the first press of a
     * button on any of them: the page's next poll finds them all, and their events come after. */
    let listed = false;
    /** Whether the listing's events are still to come. */
    let announcing = false;
    const list = () => {
      if (listed) return;
      listed = true;
      announcing = true;
      const announce = () => {
        for (const slot of slots) {
          if (!slot) continue;
          const event = new Event('gamepadconnected');
          Object.defineProperty(event, 'gamepad', { value: slot });
          window.dispatchEvent(event);
        }
        announcing = false;
      };
      requestAnimationFrame(() => requestAnimationFrame(announce));
    };
    /** The changes WebHID saw that the Gamepad API has yet to show, oldest first, each with the
     * moment it shows from. */
    const lagging: { from: number; show: () => void }[] = [];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => {
        const now = performance.now();
        while (lagging.length > 0 && lagging[0].from <= now) lagging.shift()!.show();
        return listed ? [...slots] : [null, null, null, null];
      }
    });
    /** Sets a control of a pad's Gamepad API slots a moment after WebHID saw it, stamped with that
     * moment, for whatever reads the pads from then: Chrome keeps the pads in its own process,
     * where a busy page holds nothing up. */
    const later = (pad: Pad, index: number, value: number, lists: boolean) => {
      const from = performance.now() + LAG;
      lagging.push({
        from,
        show() {
          for (const at of pad.slots) {
            const slot = slots[at]!;
            slot.buttons[index] = button(value);
            slot.timestamp = from;
          }
          if (lists) list();
        }
      });
    };

    const fakes: Fakes = {
      pickNext: undefined,
      pickers: [],
      press(name, index, down) {
        const pad = pads[name];
        if (down) pad.held.add(index);
        else pad.held.delete(index);
        send(pad);
        later(pad, index, down ? 1 : 0, down);
      },
      pull(name, value) {
        const pad = pads[name];
        pad.l2 = value;
        send(pad);
        later(pad, 6, value, false);
      },
      caughtUp: () => lagging.length === 0 && !announcing
    };
    (window as unknown as { fakes: Fakes }).fakes = fakes;

    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [...approved],
      // The picker lists every DualSense alike, so it approves whichever the test chose.
      requestDevice: async ({ filters }: { filters: unknown[] }) => {
        fakes.pickers.push(filters);
        const pick = fakes.pickNext;
        fakes.pickNext = undefined;
        if (pick === undefined) return [];
        const device = pads[pick].device;
        if (!approved.includes(device)) approved.push(device);
        return [device];
      }
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    // A worker would see the browser's own WebHID, not this one.
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
  }, config);
}

/** Opens the tester on the fakes, with WebHID live, once the page has done what it does as it
 * loads: the last of it is JetBrains Mono, which comes once the browser is first idle
 * (later.svelte.ts), and setting the page's text in it, after which the browser is idle again, or
 * in Safari, which has no idle callback, a moment later. Until then, a press can find the page
 * too busy to poll the Gamepad API soon enough for the press that lists the pads to pair with
 * WebHID's. */
async function open(page: Page, config: Config): Promise<void> {
  await fake(page, config);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-webhid', 'live');
  await page.waitForFunction(() =>
    [...document.fonts].some((f) => f.family.includes('JetBrains Mono') && f.status === 'loaded')
  );
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        if ('requestIdleCallback' in window) requestIdleCallback(() => done(), { timeout: 2000 });
        else setTimeout(done, 500);
      })
  );
}

/** Waits until the page has read every change made to the pads through the Gamepad API, and the
 * events of any pads it lists have come, and then for a frame, in which the page polls them. */
async function caughtUp(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { fakes: Fakes }).fakes.caughtUp());
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
}

/** Presses a button on each pad at once and lets it go, holding it as a player does, then waits
 * for both sources to see it, and for any link the press makes to be decided. Each wait lasts at
 * least until the page has polled the change through the Gamepad API, however busy the page is: a
 * reading that never sees the press links nothing, and the press that lists the pads shows only
 * at the page's next poll, which a busy page can put off past a player's hold. */
async function tap(page: Page, pads: string[], index = CROSS): Promise<void> {
  const press = (down: boolean) =>
    page.evaluate(
      ([pads, index, down]) => {
        const { fakes } = window as unknown as { fakes: Fakes };
        for (const pad of pads) fakes.press(pad, index, down);
      },
      [pads, index, down] as const
    );
  await press(true);
  await Promise.all([page.waitForTimeout(150), caughtUp(page)]);
  await press(false);
  await Promise.all([page.waitForTimeout(400), caughtUp(page)]);
}

/** The controller tabs, while there are several. */
function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Controllers' }).locator('button.tab:not(.all)');
}

/** What a pad's pulled L2 lights: the tabs whose lamps light, by what screen readers hear of
 * them, or with a single pad on the stage, "stage" where its drawing's L2 is pressed. L2 is held,
 * and let go, at least until the page has polled it through the Gamepad API, as `tap` holds a
 * button. */
async function lit(page: Page, pad: string): Promise<string[]> {
  const pull = (value: number) =>
    page.evaluate(
      ([pad, value]) => (window as unknown as { fakes: Fakes }).fakes.pull(pad, value),
      [pad, value] as const
    );
  await pull(1);
  await Promise.all([page.waitForTimeout(250), caughtUp(page)]);
  const lit = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('nav button.tab:not(.all)')];
    if (tabs.length > 0) {
      return tabs.filter((t) => t.querySelector('.lamp.on')).map((t) => t.ariaLabel ?? '');
    }
    const trigger = document.querySelector('#stage [data-control="left_trigger"]');
    return trigger?.classList.contains('pressed') ? ['stage'] : [];
  });
  await pull(0);
  await Promise.all([page.waitForTimeout(250), caughtUp(page)]);
  return lit;
}

/** Chooses the one tab a pad's L2 lights. */
async function chooseTab(page: Page, pad: string): Promise<void> {
  const on = await lit(page, pad);
  expect(on, pad).toHaveLength(1);
  await tabs(page)
    .and(page.locator(`[aria-label="${on[0]}"]`))
    .click();
}

/** The chosen pad's source, in its pad tools. */
function source(page: Page, name: 'Gamepad API' | 'WebHID') {
  return page
    .locator('#stage .pad-tools')
    .getByRole('group', { name: 'Read through' })
    .getByRole('button', { name, exact: true });
}

/** The chosen pad's heading in its details, which names the source it is read through. */
function through(page: Page, via: 'Gamepad API' | 'WebHID') {
  const name = via === 'WebHID' ? /, through WebHID$/ : /, through the Gamepad API$/;
  return page.locator('article.controller').getByRole('heading', { level: 2, name });
}

/** The request for a press that links a pad's readings: naming the other pad where another in
 * use shares its ids, and otherwise, `alone`, beside a reading the player never sees. */
function ask(page: Page, alone = false) {
  return page
    .locator('#stage .pad-tools')
    .getByText(
      alone
        ? 'Press a button on this pad to switch to WebHID.'
        : 'Two pads match. Press a button on this one.'
    );
}

/** Waits until WebHID has declared as many readings as `count`, as screen readers are told. A
 * device the picker approves is opened after it, and declared on its first report. */
async function declared(page: Page, count: number): Promise<void> {
  const told = page
    .locator('[aria-live="polite"] p')
    .filter({ hasText: /connected through WebHID/ });
  await expect(told).toHaveCount(count);
}

const WEBHID = /read through WebHID$/;

/** What the screen showed as it changed: whether the stage drew the PS button pressed, and the
 * reading whose details were open, by its heading's id. */
interface Seen {
  home: boolean;
  heading: string | undefined;
}

/** Taps a button on a pad, as `tap` does, and returns what the screen showed after every change
 * it made on the way. */
async function watchTap(page: Page, pads: string[]): Promise<Seen[]> {
  await page.evaluate(() => {
    const seen: Seen[] = [];
    const look = () =>
      seen.push({
        home:
          document.querySelector('#stage [data-control="guide"]')?.classList.contains('pressed') ===
          true,
        heading: document.querySelector('#stage [data-pad-name] .name')?.id
      });
    const observer = new MutationObserver(look);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    Object.assign(window, { watched: { seen, observer } });
  });
  await tap(page, pads);
  return page.evaluate(() => {
    const { watched } = window as unknown as {
      watched: { seen: Seen[]; observer: MutationObserver };
    };
    watched.observer.disconnect();
    return watched.seen;
  });
}

test('the Bluetooth device Windows keeps beside a pad on its cable gets no tab once the pad is used', async ({
  page
}) => {
  await open(page, { kept: [0], pads: [{ name: 'A', slots: [1] }] });

  // ✕ lists both: the pad's release is a change, the PS button the other was listed holding is
  // not, so it waits unseen and the pad shows alone. While ✕ is held, the stage draws the pad,
  // never the other device holding PS.
  const seen = await watchTap(page, ['A']);
  expect(seen.some((s) => s.home)).toBe(false);
  for (const { heading } of seen) expect([undefined, 'controller-gamepad-1']).toContain(heading);
  await expect(through(page, 'Gamepad API')).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
  expect(await lit(page, 'A')).toEqual(['stage']);
  // Nor does it take a number from the device it waits beside.
  await expect(through(page, 'Gamepad API')).toHaveAccessibleName(
    /^DualSense Wireless Controller, through/
  );

  // WebHID on it: the picker approves it, but another Gamepad API reading has its ids, so it asks
  // for a press, as for a pad alone, and its WebHID reading waits unseen.
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'A'));
  await source(page, 'WebHID').click();
  await expect(ask(page, true)).toBeVisible();
  await declared(page, 1);
  await expect(tabs(page)).toHaveCount(0);

  // ✕ through both links them: one pad, through WebHID, and still no tab for the other device.
  await tap(page, ['A']);
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(ask(page, true)).toHaveCount(0);
  await expect(tabs(page)).toHaveCount(0);
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  expect(await lit(page, 'A')).toEqual(['stage']);
  expect(await page.evaluate(() => (window as unknown as { fakes: Fakes }).fakes.pickers)).toEqual([
    MODEL
  ]);
});

test('the same, with the pad approved on an earlier visit, never leaves the stage empty', async ({
  page
}) => {
  await open(page, { kept: [0], pads: [{ name: 'A', slots: [1], approved: true }] });
  // Read through WebHID as the page loads, before the browser lists any pad.
  await expect(through(page, 'WebHID')).toBeVisible();

  // ✕ lists both, the device Windows keeps first; the press links the pad's readings. The stage
  // draws one of the pad's own readings throughout, never the other device holding PS.
  const seen = await watchTap(page, ['A']);
  expect(seen.some((s) => s.home)).toBe(false);
  for (const { heading } of seen) {
    expect(['controller-webhid-0', 'controller-gamepad-1']).toContain(heading);
  }
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
  expect(await lit(page, 'A')).toEqual(['stage']);
  await expect(page.locator('#stage [data-pad-name]')).toHaveCount(1);
});

test('a DualSense the Gamepad API lists with no ids, as Chrome on a Mac does, links by its name and shows once', async ({
  page
}) => {
  await open(page, { id: MAC_ID, pads: [{ name: 'A', slots: [0], approved: true }] });
  await expect(through(page, 'WebHID')).toBeVisible();
  // ✕ lists it through the Gamepad API too, with its name and no ids: the name links the two.
  await tap(page, ['A']);
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
  expect(await lit(page, 'A')).toEqual(['stage']);
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
});

test('a DualSense the Gamepad API lists with no ids is offered WebHID by its model, which Light opens the picker for', async ({
  page
}) => {
  await open(page, { id: MAC_ID, pads: [{ name: 'A', slots: [0] }] });
  await tap(page, ['A']);
  await expect(through(page, 'Gamepad API')).toBeVisible();
  // Its name settles its model, so What it is links to WebHID as for a pad with ids.
  await expect(
    page.locator('#details [data-source="gamepad"]').getByRole('button', { name: 'Use WebHID' })
  ).toBeVisible();

  // Light opens the picker for that model alone, and the light panel once WebHID reads the pad.
  const light = page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Light', exact: true });
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    (window as unknown as { fakes: Fakes }).fakes.pickNext = 'A';
  });
  await light.click();
  await expect(through(page, 'WebHID')).toBeVisible();
  const pickers = await page.evaluate(() => (window as unknown as { fakes: Fakes }).fakes.pickers);
  expect(pickers).toEqual([MODEL]);
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-light-panel]').getByLabel('Light bar colour')).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
});

test('a DualSense approved on an earlier visit, listed with another of its model at the first press, never shows twice', async ({
  page
}) => {
  // A was approved on an earlier visit; B sits in the lower slot.
  await open(page, {
    pads: [
      { name: 'A', slots: [1], approved: true },
      { name: 'B', slots: [0] }
    ]
  });
  await expect(through(page, 'WebHID')).toBeVisible();

  // ✕ on B lists both pads at once. B shows; A, untouched, waits unseen through both sources,
  // since nothing yet says which Gamepad API pad its WebHID reading is.
  await tap(page, ['B']);
  await expect(through(page, 'Gamepad API')).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
  expect(await lit(page, 'B')).toEqual(['stage']);

  // Used, A shows, once, through the Gamepad API; B keeps its one tab.
  const a = await lit(page, 'A');
  expect(a).toHaveLength(1);
  expect(a[0]).not.toMatch(WEBHID);
  await expect(tabs(page)).toHaveCount(2);

  // ✕ on A links its readings: each pad has one tab, A's through WebHID.
  await tap(page, ['A']);
  await expect(tabs(page)).toHaveCount(2);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(1);
  const [onA, onB] = [await lit(page, 'A'), await lit(page, 'B')];
  expect(onA).toHaveLength(1);
  expect(onA[0]).toMatch(WEBHID);
  expect(onB).toHaveLength(1);
  expect(onB[0]).not.toMatch(WEBHID);
});

test('when the picker approves the other DualSense, WebHID again opens the picker, and each press links its own pad', async ({
  page
}) => {
  await open(page, {
    pads: [
      { name: 'A', slots: [0] },
      { name: 'B', slots: [1] }
    ]
  });
  // The first press lists both; each pad is used, so each has a tab.
  await tap(page, ['A']);
  await tap(page, ['B'], TRIANGLE);
  await expect(tabs(page)).toHaveCount(2);

  // B chosen, WebHID on it: the picker cannot tell the two apart, and approves A.
  await chooseTab(page, 'B');
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'A'));
  await source(page, 'WebHID').click();
  await expect(ask(page)).toBeVisible();
  await declared(page, 1);
  // ✕ on B links nothing, since WebHID reads A: it still asks, and nothing shows twice.
  await tap(page, ['B']);
  await expect(ask(page)).toBeVisible();
  await expect(tabs(page)).toHaveCount(2);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(0);

  // WebHID again opens the picker, which approves B this time; ✕ on B links it.
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'B'));
  await source(page, 'WebHID').click();
  expect(await page.evaluate(() => (window as unknown as { fakes: Fakes }).fakes.pickers)).toEqual([
    MODEL,
    MODEL
  ]);
  await declared(page, 2);
  await tap(page, ['B']);
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
  const onB = await lit(page, 'B');
  expect(onB).toHaveLength(1);
  expect(onB[0]).toMatch(WEBHID);

  // A's own press links A, whose WebHID reading the first picker approved.
  await tap(page, ['A']);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(2);
  const onA = await lit(page, 'A');
  expect(onA).toHaveLength(1);
  expect(onA[0]).toMatch(WEBHID);
});

test('Light on one of two DualSenses asks for a press where WebHID reads one unlinked, and opens on the press', async ({
  page
}) => {
  // A was approved on an earlier visit; B sits in the lower slot.
  await open(page, {
    pads: [
      { name: 'A', slots: [1], approved: true },
      { name: 'B', slots: [0] }
    ]
  });
  await tap(page, ['B']);
  // A shows through the Gamepad API once used, with WebHID reading it unlinked.
  expect(await lit(page, 'A')).toHaveLength(1);
  await chooseTab(page, 'A');
  await expect(through(page, 'Gamepad API')).toBeVisible();

  // Light asks for a press on A, rather than opening the picker, and opens nothing yet.
  const light = page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Light', exact: true });
  await light.click();
  await expect(ask(page)).toBeVisible();
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-light-panel]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { fakes: Fakes }).fakes.pickers)).toEqual(
    []
  );

  // ✕ on A links it: A is read through WebHID, with the light panel open.
  await tap(page, ['A']);
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-light-panel]')).toBeVisible();
});

test('Triggers on one of two DualSenses opens the picker, asks for a press on the pad it approved, and opens on the press', async ({
  page
}) => {
  await open(page, {
    pads: [
      { name: 'A', slots: [0] },
      { name: 'B', slots: [1] }
    ]
  });
  await tap(page, ['A']);
  await tap(page, ['B'], TRIANGLE);
  await chooseTab(page, 'B');

  // The picker approves B, which shares its ids with A, so a press is asked for.
  const triggers = page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Triggers', exact: true });
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'B'));
  await triggers.click();
  await expect(ask(page)).toBeVisible();
  await declared(page, 1);
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toHaveCount(0);

  // ✕ on B links it: B is read through WebHID, with the trigger test open.
  await tap(page, ['B']);
  await expect(through(page, 'WebHID')).toBeVisible();
  await expect(triggers).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toBeVisible();
});

test('a press asked for ends when the picker brings nothing to link, or the Gamepad API is chosen', async ({
  page
}) => {
  await open(page, {
    pads: [
      { name: 'A', slots: [0], approved: true },
      { name: 'B', slots: [1] }
    ]
  });
  await expect(through(page, 'WebHID')).toBeVisible();
  // ✕ on A lists both pads and links A's readings; △ on B uses it.
  await tap(page, ['A']);
  await tap(page, ['B'], TRIANGLE);
  await expect(tabs(page)).toHaveCount(2);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(1);

  // WebHID on B, and the picker approves A, read and linked already: nothing comes to link, so
  // the request ends after a moment, and B stays in the Gamepad API.
  await chooseTab(page, 'B');
  // The request's live region is there before it speaks, so screen readers hear it.
  const said = page.locator('#stage .pad-tools [role="status"].press');
  await expect(said).toHaveText('');
  await expect(said).not.toHaveCSS('display', 'none');
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'A'));
  await source(page, 'WebHID').click();
  await expect(ask(page)).toBeVisible();
  await expect(ask(page)).toHaveCount(0, { timeout: 4_000 });
  await expect(through(page, 'Gamepad API')).toBeVisible();

  // WebHID again, and the picker approves B: its reading waits for a press. The Gamepad API ends
  // the request instead, and B stays there once a press links its readings.
  await page.evaluate(() => ((window as unknown as { fakes: Fakes }).fakes.pickNext = 'B'));
  await source(page, 'WebHID').click();
  await expect(ask(page)).toBeVisible();
  await declared(page, 2);
  await source(page, 'Gamepad API').click();
  await expect(ask(page)).toHaveCount(0);
  await tap(page, ['B']);
  await expect(through(page, 'Gamepad API')).toBeVisible();
  await expect(source(page, 'Gamepad API')).toHaveAttribute('aria-pressed', 'true');
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { fakes: Fakes }).fakes.pickers)).toEqual([
    MODEL,
    MODEL
  ]);
});

test('choosing the Gamepad API on one of two linked DualSenses leaves the other in WebHID', async ({
  page
}) => {
  await open(page, {
    pads: [
      { name: 'A', slots: [0], approved: true },
      { name: 'B', slots: [1], approved: true }
    ]
  });
  // Both read through WebHID as the page loads; a press on each links its readings.
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(2);
  await tap(page, ['A']);
  await tap(page, ['B']);
  await expect(tabs(page)).toHaveCount(2);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(2);

  // The Gamepad API on B: B switches, A stays in WebHID, and the model remembers the choice.
  await chooseTab(page, 'B');
  await source(page, 'Gamepad API').click();
  await expect(through(page, 'Gamepad API')).toBeVisible();
  const [onA, onB] = [await lit(page, 'A'), await lit(page, 'B')];
  expect(onA).toHaveLength(1);
  expect(onA[0]).toMatch(WEBHID);
  expect(onB).toHaveLength(1);
  expect(onB[0]).not.toMatch(WEBHID);
  expect(await page.evaluate(() => localStorage.getItem('padbench.sources'))).toBe(
    '{"054c:0ce6":"gamepad"}'
  );
});

test('a press through both pads at once links neither', async ({ page }) => {
  // A was approved on an earlier visit; B sits in the lower slot, so the browser reads it first.
  await open(page, {
    pads: [
      { name: 'A', slots: [1], approved: true },
      { name: 'B', slots: [0] }
    ]
  });
  // △ on B lists both, and L2 on A uses it: two tabs through the Gamepad API, A's WebHID reading
  // waiting unseen for a press to say which pad it is.
  await tap(page, ['B'], TRIANGLE);
  await lit(page, 'A');
  await expect(tabs(page)).toHaveCount(2);

  // ✕ on both at once: WebHID sees A's, the Gamepad API both, so neither links.
  await tap(page, ['A', 'B']);
  await expect(tabs(page)).toHaveCount(2);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(0);
  for (const pad of ['A', 'B']) {
    const on = await lit(page, pad);
    expect(on, pad).toHaveLength(1);
    expect(on[0], pad).not.toMatch(WEBHID);
  }

  // ✕ on A alone links A's readings.
  await tap(page, ['A']);
  await expect(tabs(page).filter({ hasText: 'read through WebHID' })).toHaveCount(1);
  const onA = await lit(page, 'A');
  expect(onA).toHaveLength(1);
  expect(onA[0]).toMatch(WEBHID);
});
