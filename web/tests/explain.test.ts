import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { HELP } from './help-words';
import { phoneBrowser } from './phone';

// The tester's "?"s (docs/plan.md, Help center, From the tester): each opens two or three
// sentences in place, a popover on a computer and a sheet from the bottom on a phone, with Read
// more, which opens the part of Help it names, in a new tab on the website and in Help's window in
// the app. A press, Enter or Space opens it; Escape, a press beside it and the "?" again close it,
// and focus goes back to the "?". Screen readers hear it by its question, once for each term in a
// view, and a source's "?" says what the source's values say. Open, it is filled, not only
// coloured, in High contrast and in forced colours. The tests name what the "?"s say by their
// messages, so their words change without the tests.

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

/** Fakes the Gamepad API in the page with a DualSense, as Chrome lists one, which `plug()`
 * connects. */
async function fakePad(page: Page): Promise<void> {
  await page.addInitScript((id) => {
    const pad = {
      id,
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    (window as unknown as { plug(): void }).plug = () => {
      slots[0] = pad;
      const event = new Event('gamepadconnected');
      Object.defineProperty(event, 'gamepad', { value: pad });
      window.dispatchEvent(event);
    };
  }, DUALSENSE);
}

/** Opens the tester and connects the faked DualSense, until its cards show. */
async function withPad(page: Page): Promise<void> {
  await fakePad(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as { plug(): void }).plug());
  await expect(page.locator('#stage [data-tile="sticks"]')).toBeVisible();
}

/** What the fake app records of the commands the page invoked, and how it drives its engine. */
type FakeApp = {
  engine: { invoked: string[]; rate(hz: number): void; rows(count: number, stepUs: number): void };
};

/** The engine's declaration of a DualSense read through its HID reader, from the samples. */
function hidDevice(): Record<string, unknown> {
  const sample = new URL('../../shared/protocol/messages/hid.jsonl', import.meta.url);
  return readFileSync(sample, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((message) => message.type === 'device');
}

/** A fake of the app's host, in the page, whose engine reads a DualSense through its HID reader,
 * every report counted, and records every command the page invokes. */
async function fakeApp(page: Page): Promise<void> {
  await page.addInitScript((declared) => {
    type Callback = (data: unknown) => void;
    const callbacks = new Map<number, Callback>();
    let nextId = 1;
    let channel: number | undefined;
    let index = 0;
    let seq = 1;
    let stream = 'thinned';
    let lastRow = 0;
    const invoked: string[] = [];
    // The engine's clock runs far from the page's, as a real one does.
    const now = () => Math.round(performance.now() * 1000) + 5_000_000_000;
    const send = (message: Record<string, unknown>) => {
      const delivered = { message: JSON.stringify({ ...message, seq: seq++ }), index: index++ };
      if (channel !== undefined) callbacks.get(channel)?.(delivered);
    };
    const line = () => ({ ...declared, id: 1, t: now(), n: 0, stream });
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      transformCallback(callback: Callback) {
        callbacks.set(nextId, callback);
        return nextId++;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      async invoke(cmd: string, args: Record<string, unknown>) {
        const strings = Object.values(args ?? {}).filter((arg) => typeof arg === 'string');
        invoked.push([cmd, ...strings].join(' '));
        if (cmd === 'window_maximized') return false;
        if (cmd === 'engine_attach') {
          channel = (args.channel as { id: number }).id;
          index = 0;
          const { req } = args;
          setTimeout(() => {
            const hello = { session: 'e2e00001', protocol: '0.1', engine: '0.1.0' };
            send({ type: 'hello', req, ...hello, keyboard: false, t: now() });
            stream = 'thinned';
            send(line());
            send({ type: 'ack', req, ok: true, code: 'ok' });
          });
          return null;
        }
        if (cmd === 'engine_send') {
          const command = args.command as { type: string; req: number; stream?: string };
          const { type, req } = command;
          // As the engine answers a stream asked for: the device line with it, then the ack.
          if (type === 'stream') stream = command.stream!;
          setTimeout(() => {
            if (type === 'stream') send(line());
            send(
              type === 'clock'
                ? { type, req, t: now() }
                : { type: 'ack', req, ok: true, code: 'ok' }
            );
          });
        }
        return null;
      }
    };
    const axes = (declared.state as { axes: number[] }).axes;
    (window as unknown as FakeApp).engine = {
      invoked,
      rate(hz) {
        send({ type: 'rate', id: 1, t: now(), hz, kind: 'reports', windowUs: 1_000_000 });
      },
      rows(count, stepUs) {
        const start = Math.max(now(), lastRow + 1);
        lastRow = start + (count - 1) * stepUs;
        const a = Array.from({ length: count }, (_, i) => [start + i * stepUs, ...axes]);
        send({ type: 'batch', id: 1, n: 0, b: [], a });
      }
    };
  }, hidDevice());
}

/** A "?" in a view, by the question screen readers hear it as. */
function explain(within: Page | Locator, question: string): Locator {
  return within.getByRole('button', { name: question, exact: true });
}

/** The open explanation, by its question. */
function explanation(page: Page, question: string): Locator {
  return page.getByRole('dialog', { name: question, exact: true });
}

/** Every "?" a view holds, by its question. */
function questions(view: Locator): Promise<string[]> {
  return view
    .locator('[data-explain]')
    .evaluateAll((all) => all.map((button) => button.getAttribute('aria-label')!));
}

/** Presses the page where a box's middle is, whatever covers it. */
async function pressAt(page: Page, box: Locator): Promise<void> {
  const { x, y, width, height } = (await box.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
}

async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name, exact: true }).click();
}

test('a "?" opens two or three sentences in place, which Escape, a press beside them and the "?" again close', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withPad(page);
  const drift = explain(page.locator('#stage'), HELP.help_explain_drift_q);
  const shown = explanation(page, HELP.help_explain_drift_q);
  await expect(drift).toHaveAttribute('aria-expanded', 'false');
  await expect(shown).toHaveCount(0);

  // Opened, it says its sentences beside the "?", which shows it is open.
  await drift.click();
  await expect(shown).toBeVisible();
  await expect(shown).toHaveAccessibleDescription(HELP.help_explain_drift);
  await expect(shown.getByRole('heading')).toHaveText(HELP.help_explain_drift_q);
  await expect(drift).toHaveAttribute('aria-expanded', 'true');
  const [mark, box] = [(await drift.boundingBox())!, (await shown.boundingBox())!];
  const gap = Math.min(
    Math.abs(box.y - (mark.y + mark.height)),
    Math.abs(mark.y - (box.y + box.height))
  );
  expect(gap).toBeLessThan(12);
  expect(box.x).toBeLessThanOrEqual(mark.x + 1);
  expect(box.x + box.width).toBeGreaterThan(mark.x);
  // Read more, at the part it names, in a new tab.
  const more = shown.getByRole('link', { name: HELP.help_explain_more });
  await expect(more).toHaveAttribute('href', /\/help\/sticks#drift$/);
  await expect(more).toHaveAttribute('target', '_blank');

  // Escape closes it, and focus goes back to the "?".
  await page.keyboard.press('Escape');
  await expect(shown).toHaveCount(0);
  await expect(drift).toBeFocused();
  await expect(drift).toHaveAttribute('aria-expanded', 'false');

  // A press beside it closes it.
  await drift.click();
  await expect(shown).toBeVisible();
  await page.mouse.click(8, 450);
  await expect(shown).toHaveCount(0);
  await expect(drift).toBeFocused();

  // So does the "?" pressed again.
  await drift.click();
  await expect(shown).toBeVisible();
  await pressAt(page, drift);
  await expect(shown).toHaveCount(0);

  // A press inside it leaves it open.
  await drift.click();
  await shown.getByRole('heading').click();
  await expect(shown).toBeVisible();
});

test('a "?" opens from the keyboard: its explanation takes focus, Tab reaches Read more, and Escape gives it back', async ({
  page
}) => {
  await withPad(page);
  const edge = explain(page.locator('#stage'), HELP.help_explain_edge_q);
  const shown = explanation(page, HELP.help_explain_edge_q);
  await edge.focus();
  await page.keyboard.press('Enter');
  await expect(shown).toBeVisible();
  await expect(shown).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(shown.getByRole('link', { name: HELP.help_explain_more })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shown).toHaveCount(0);
  await expect(edge).toBeFocused();
  // Space opens it too; the focus ring marks the "?" after, as every control's does.
  await page.keyboard.press('Space');
  await expect(shown).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edge).toBeFocused();
  await expect(edge).toHaveCSS('outline-style', 'solid');
  await expect(edge).toHaveCSS('outline-width', '2px');
});

test('Read more opens Help at the part it names, in a new tab beside the tester, and closes the explanation', async ({
  page,
  context
}) => {
  await withPad(page);
  await explain(page.locator('#stage'), HELP.help_explain_edge_q).click();
  const shown = explanation(page, HELP.help_explain_edge_q);
  await expect(shown).toContainText(HELP.help_explain_edge);
  const [help] = await Promise.all([
    context.waitForEvent('page'),
    shown.getByRole('link', { name: HELP.help_explain_more }).click()
  ]);
  await expect(help).toHaveURL(/\/help\/sticks#edge$/);
  await expect(help.locator('main h3[id="edge"]')).toBeInViewport();
  await expect(shown).toHaveCount(0);
  // The tester stays as it was, still reading its pad.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#stage [data-tile="sticks"]')).toBeVisible();
});

test('each term has one "?" in each view, the stage, the Controller tab and the Raw tab, which says it is not read only once', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withPad(page);
  const stage = page.locator('#stage');
  const asked = await questions(stage);
  expect(asked).toEqual(
    expect.arrayContaining([
      HELP.help_explain_source_q,
      HELP.help_explain_buttons_q,
      HELP.help_explain_sticks_q,
      HELP.help_explain_drift_q,
      HELP.help_explain_edge_q
    ])
  );
  expect(new Set(asked).size).toBe(asked.length);
  // Beside a card's title, never inside it, so the heading stays the card's name.
  const sticks = stage.locator('[data-tile="sticks"]');
  // Drift's and Edge's, a row apart, so no two targets come within 24 pixels of each other;
  // Edge's says what Average error, between them, is.
  const marks = await sticks
    .locator('[data-explain]')
    .evaluateAll((all) => all.map((mark) => mark.getBoundingClientRect().top));
  for (const [i, top] of marks.entries()) {
    for (const other of marks.slice(i + 1))
      expect(Math.abs(other - top)).toBeGreaterThanOrEqual(24);
  }
  await expect(sticks.getByRole('heading')).toHaveAccessibleName('Sticks');
  await expect(sticks.getByRole('heading').locator('[data-explain]')).toHaveCount(0);

  const details = page.locator('article.controller');
  await openTab(page, 'Controller');
  const listed = await questions(details);
  expect(listed).toContain(HELP.help_explain_report_rate_q);
  expect(new Set(listed).size).toBe(listed.length);

  // The browser's Gamepad API reads none of the touchpad, motion and battery: the first to say so
  // has the "?", and the two after it none.
  await openTab(page, 'Raw');
  const raw = await questions(details);
  expect(raw.filter((question) => question === HELP.help_explain_extra_none_q)).toHaveLength(1);
  expect(raw).toEqual(
    expect.arrayContaining([HELP.help_explain_changes_q, HELP.help_explain_measured_rate_q])
  );
  expect(new Set(raw).size).toBe(raw.length);
  await expect(details.locator('[data-touch] [data-explain]')).toHaveCount(1);
  await expect(details.locator('[data-motion] [data-explain]')).toHaveCount(0);
  await expect(details.locator('[data-battery] [data-explain]')).toHaveCount(0);
});

test('a source\'s "?" says what its values say: through the browser\'s Gamepad API, the polling rate is not measurable here', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withPad(page);

  // Beside the source's segments: the rate's sentence, then the buttons', and Read more at the
  // rate's part.
  const source = explain(page.locator('#stage'), HELP.help_explain_source_q);
  await source.click();
  let shown = explanation(page, HELP.help_explain_source_q);
  await expect(shown).toHaveAccessibleDescription(
    `${HELP.help_explain_rate_none} ${HELP.help_explain_changes_sampled}`
  );
  await expect(shown.getByRole('link')).toHaveAttribute(
    'href',
    /\/help\/polling-rate#not-measurable$/
  );
  await page.keyboard.press('Escape');

  // The Controller tab says it is not measurable here, and why.
  const details = page.locator('article.controller');
  await openTab(page, 'Controller');
  await expect(details.locator('[data-rate]')).toHaveText('Not measurable here');
  await explain(details, HELP.help_explain_report_rate_q).click();
  shown = explanation(page, HELP.help_explain_report_rate_q);
  await expect(shown).toHaveAccessibleDescription(HELP.help_explain_rate_none);
  await page.keyboard.press('Escape');

  // The Raw tab's lines on what the source measures, each by its value.
  await openTab(page, 'Raw');
  await explain(details, HELP.help_explain_changes_q).click();
  shown = explanation(page, HELP.help_explain_changes_q);
  await expect(shown).toHaveAccessibleDescription(HELP.help_explain_changes_sampled);
  await expect(shown.getByRole('link')).toHaveAttribute('href', /\/help\/buttons#readings$/);
  await page.keyboard.press('Escape');
  await explain(details, HELP.help_explain_extra_none_q).click();
  shown = explanation(page, HELP.help_explain_extra_none_q);
  await expect(shown).toHaveAccessibleDescription(HELP.help_explain_extra_none);
  await expect(shown.getByRole('link')).toHaveAttribute('href', /\/help\/sources#extras$/);
});

test('in the app, the Polling rate card\'s "?" says every report is counted, its figures have their own, and Read more opens Help\'s window', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApp(page);
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-engine', 'live');
  const card = page.locator('#stage [data-tile="rate"]');
  await expect(card).toBeVisible();
  await page.evaluate(() => (window as unknown as FakeApp).engine.rate(1000));
  // Every report's time, once the card has asked for the full stream, which the engine sends.
  const spread = card.locator('[data-timing-spread]');
  await expect
    .poll(async () => {
      await page.evaluate(() => (window as unknown as FakeApp).engine.rows(200, 1000));
      return spread.isVisible();
    })
    .toBe(true);

  await explain(card, HELP.help_explain_rate_q).click();
  const shown = explanation(page, HELP.help_explain_rate_q);
  await expect(shown).toHaveAccessibleDescription(
    `${HELP.help_explain_rate} ${HELP.help_explain_rate_reports}`
  );
  const more = shown.getByRole('link', { name: HELP.help_explain_more });
  await expect(more).toHaveAttribute('href', /\/help\/polling-rate#every-report$/);
  await more.click();
  await expect(shown).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as FakeApp).engine.invoked.filter((c) => c.startsWith('help_open'))
      )
    )
    .toEqual(['help_open /help/polling-rate#every-report']);
  // The tester stays, in its window, and nothing opened beside it.
  expect(page.context().pages()).toHaveLength(1);

  // Jitter, the figure that needs explaining, has a "?" of its own, at the part on how evenly
  // reports come; the median interval and the longest gap say what they are.
  const figures = card.locator('[data-timing-spread]');
  await expect(figures.locator('[data-explain]')).toHaveCount(1);
  await explain(figures, HELP.help_explain_jitter_q).click();
  const jitter = explanation(page, HELP.help_explain_jitter_q);
  await expect(jitter).toHaveAccessibleDescription(HELP.help_explain_jitter);
  await expect(jitter.getByRole('link')).toHaveAttribute('href', /\/help\/polling-rate#timing$/);
  await page.keyboard.press('Escape');
});

test('on a phone, a "?" opens a sheet across the screen\'s foot, which Escape and a press beside it close', async ({
  page
}) => {
  await phoneBrowser(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await withPad(page);
  const drift = explain(page.locator('#stage'), HELP.help_explain_drift_q);
  const shown = explanation(page, HELP.help_explain_drift_q);
  await drift.click();
  await expect(shown).toBeVisible();
  const box = (await shown.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
  await expect(shown.getByRole('link', { name: HELP.help_explain_more })).toHaveAttribute(
    'href',
    /\/help\/sticks#drift$/
  );
  await page.keyboard.press('Escape');
  await expect(shown).toHaveCount(0);
  await expect(drift).toBeFocused();

  await drift.click();
  await expect(shown).toBeVisible();
  await page.mouse.click(195, 100);
  await expect(shown).toHaveCount(0);

  // Held sideways too.
  await page.setViewportSize({ width: 844, height: 390 });
  await drift.click();
  const side = (await shown.boundingBox())!;
  expect(side.width).toBe(844);
  expect(Math.round(side.y + side.height)).toBe(390);
});

/** A colour as the browser paints it, in sRGB, read back through a canvas. */
function painted(page: Page, colour: string): Promise<number[]> {
  return page.evaluate((colour) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = colour;
    g.fillRect(0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, colour);
}

/** WCAG's contrast ratio between two sRGB colours. */
function contrast(a: number[], b: number[]): number {
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** How a "?" draws its disc and its question mark. */
function drawn(mark: Locator): Promise<{ disc: string; glyph: string; surface: string }> {
  return mark.evaluate((button) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--surface)';
    document.body.append(probe);
    const surface = getComputedStyle(probe).color;
    probe.remove();
    return {
      disc: getComputedStyle(button.querySelector('circle')!).fill,
      glyph: getComputedStyle(button.querySelector('path')!).stroke,
      surface
    };
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`in High contrast, ${colorScheme}, the open "?" is filled, its question mark cut out of the disc`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('padbench.skin', 'contrast'));
    await withPad(page);
    const drift = explain(page.locator('#stage'), HELP.help_explain_drift_q);
    expect((await drawn(drift)).disc).toBe('none');
    await drift.click();
    const { disc, glyph, surface } = await drawn(drift);
    const [d, g, s] = await Promise.all([disc, glyph, surface].map((c) => painted(page, c)));
    expect(contrast(d, s)).toBeGreaterThanOrEqual(3);
    expect(contrast(g, d)).toBeGreaterThanOrEqual(3);
  });
}

test('in forced colours, the open "?" is in Highlight, and its explanation keeps an edge', async ({
  page
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await withPad(page);
  const system = (colour: string) =>
    page.evaluate((colour) => {
      const probe = document.createElement('span');
      probe.style.cssText = `forced-color-adjust: none; color: ${colour}`;
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    }, colour);
  const drift = explain(page.locator('#stage'), HELP.help_explain_drift_q);
  expect((await drawn(drift)).glyph).toBe(await system('ButtonText'));
  await drift.click();
  const { disc, glyph } = await drawn(drift);
  expect(disc).toBe(await system('Highlight'));
  expect(glyph).toBe(await system('HighlightText'));
  const box = explanation(page, HELP.help_explain_drift_q).locator('.box');
  await expect(box).toHaveCSS('border-top-style', 'solid');
  await expect(box).toHaveCSS('background-color', await system('Canvas'));
});
