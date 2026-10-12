import { expect, test, type Page } from '@playwright/test';
import { colours, shot } from './images';

// The fighting-game test (docs/plan.md, The fighting-game test), opened from Games for a pad with a
// d-pad or a left stick, faked through the Gamepad API: the commands it finds and marks Performed,
// beside the input history fighting games draw, and the fighter on the stage doing each one's move
// to the training dummy.

interface FakePad {
  connect(): void;
  /** Presses or releases a button, stamped `at`, in page milliseconds, or now. */
  press(index: number, down: boolean, at?: number): void;
}

type Fakes = { fakePad: FakePad };

/** The d-pad's buttons, the face buttons, and Share and Options, as Chrome numbers a standard
 * pad's. */
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;
const SQUARE = 2;
const CROSS = 0;
const SHARE = 8;
const OPTIONS = 9;

/** Fakes the Gamepad API in the page, with a DualShock 4 to plug in, as Chrome gives one. */
async function fakeGamepad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = {
      id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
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
    (window as unknown as Fakes).fakePad = {
      connect() {
        connected = true;
        // GamepadEvent needs a real Gamepad, so the event is a plain one carrying the fake.
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(index, down, at = performance.now()) {
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = at;
      }
    };
  });
}

/** Loads the page, plugs the pad in, and taps down on its d-pad, the press and the release far
 * enough apart for the page to tell the unit of the pad's timestamps, as it does with a pad in
 * use; until then it times each change by its own frames, not by the stamps `play` gives. */
async function plugIn(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await page.evaluate(async (down) => {
    const pad = (window as unknown as Fakes).fakePad;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const start = performance.now();
    pad.press(down, true);
    while (performance.now() - start < 150) await frame();
    pad.press(down, false);
    await frame();
    await frame();
  }, DOWN);
}

/** Plays steps of presses and releases on the pad, each read on a frame of its own and stamped
 * two frames at 60 a second after the last, however slowly the page draws behind the dialog. */
function play(page: Page, steps: [index: number, down: boolean][][]): Promise<void> {
  return page.evaluate(async (steps) => {
    const pad = (window as unknown as Fakes).fakePad;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const start = performance.now();
    for (const [k, step] of steps.entries()) {
      for (const [index, down] of step) pad.press(index, down, start + (k * 2000) / 60);
      await frame();
      await frame();
    }
  }, steps);
}

/** 2, 3, 6 on the d-pad, then the button at `attack`: a quarter-circle forward. */
function quarter(attack: number): [number, boolean][][] {
  return [
    [[DOWN, true]],
    [[RIGHT, true]],
    [[DOWN, false]],
    [
      [RIGHT, false],
      [attack, true]
    ],
    [[attack, false]]
  ];
}

/** Forward, neutral and forward again on the d-pad: a dash. */
const DASH: [number, boolean][][] = [
  [[RIGHT, true]],
  [[RIGHT, false]],
  [[RIGHT, true]],
  [[RIGHT, false]]
];

/** The button at `index` pressed and let go. */
function tap(index: number): [number, boolean][][] {
  return [[[index, true]], [[index, false]]];
}

/** Opens the test from Games, and waits for its input history, there once the test reads the pad:
 * the test's code comes with its dialog, a chunk of its own loaded as it first opens, and what the
 * pad does before that is in goes unread, so a motion played sooner would be read from partway
 * through, or not at all. */
async function open(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Fighting game', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Fighting-game test' }).locator('[data-history]')
  ).toBeAttached();
}

test('the fighting-game test marks each command performed, beside the input history @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);

  // Nothing watches for commands until the test is open.
  await play(page, quarter(SQUARE));

  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  await expect(dialog).toContainText('0 of 14 performed');
  await expect(dialog).toContainText('through the Gamepad API');
  const row = (motion: string) => dialog.locator(`li[data-motion="${motion}"]`);
  await expect(row('236')).toContainText('Quarter-circle forward + Punch');
  await expect(row('236')).toContainText('236P');
  await expect(row('236')).toContainText('Palm Flare');
  await expect(row('236')).toContainText('Not yet');
  await expect(row('66')).toContainText('Forward, forward');
  await expect(row('66')).toContainText('Dash');
  // The pad's punches and kicks, by its own labels.
  await expect(dialog.locator('[data-legend]')).toContainText('□');
  await expect(dialog.locator('[data-legend]')).toContainText('✕');

  // Each input goes into the history as it comes, newest at the top.
  const history = dialog.locator('ol.history li');
  await play(page, [[[DOWN, true]]]);
  await expect(history.first()).toHaveAttribute('data-direction', '2');
  await play(page, [[[DOWN, false]]]);
  await expect(history.first()).toHaveAttribute('data-direction', '5');

  // A quarter-circle and Square is 236P; with Cross, 236K, which a kick ends as well.
  await play(page, quarter(SQUARE));
  await expect(row('236')).toHaveAttribute('data-performed', 'true');
  await expect(row('236')).toContainText('Performed');
  await expect(row('236')).toContainText('236P,');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
  await expect(dialog.getByRole('status')).toContainText('Performed 2 3 6 P, Palm Flare');
  await expect(dialog).toContainText('1 of 14 performed');
  await play(page, quarter(CROSS));
  await expect(row('236')).toContainText('236K,');

  // Forward, neutral and forward again is a dash, with no attack.
  await play(page, DASH);
  await expect(row('66')).toHaveAttribute('data-performed', 'true');
  await expect(dialog).toContainText('2 of 14 performed');

  // Closed, the test watches nothing, and what was performed stays for the pad.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await play(page, quarter(SQUARE));
  await open(page);
  await expect(dialog).toContainText('2 of 14 performed');

  // None of it is kept in the browser.
  await page.reload();
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await expect(page.locator('.live-pad')).toBeVisible();
  await open(page);
  await expect(dialog).toContainText('0 of 14 performed');
});

test('the fighting-game test is laid out as a training mode, and fits the dialog unscrolled @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  await play(page, [...quarter(SQUARE), ...DASH]);
  await expect(dialog.locator('.history .found')).toHaveText(['66', '236P']);
  const box = async (selector: string) => (await dialog.locator(selector).boundingBox())!;
  const [lead, card, settings, view, history, commands] = await Promise.all(
    [
      '.game-top .lead',
      '[data-source-note]',
      '[data-dummy-settings]',
      '[data-view]',
      '[data-history]',
      '[data-commands]'
    ].map(box)
  );
  // The card naming the source in the top's end corner, beside the lead rather than under it;
  // under them the dummy's settings, then the view, the history down its left side, inside it,
  // and the commands beside it, as tall as it.
  expect(card.x).toBeGreaterThan(lead.x + lead.width);
  expect(card.y).toBeLessThan(lead.y + lead.height);
  expect(Math.abs(card.x + card.width - (commands.x + commands.width))).toBeLessThanOrEqual(1);
  expect(card.y + card.height).toBeLessThanOrEqual(settings.y);
  expect(settings.y + settings.height).toBeLessThanOrEqual(view.y);
  expect(history.x).toBeCloseTo(view.x, 0);
  expect(history.y).toBeGreaterThan(view.y);
  expect(history.y + history.height).toBeLessThanOrEqual(view.y + view.height + 1);
  expect(history.width).toBeLessThan(view.width / 3);
  expect(commands.x).toBeGreaterThanOrEqual(view.x + view.width);
  expect(Math.abs(commands.height - view.height)).toBeLessThanOrEqual(1);
  // The commands scroll by themselves, and the dialog does not.
  const scrolls = (selector: string) =>
    dialog.locator(selector).evaluate((e) => e.scrollHeight > e.clientHeight);
  expect(await scrolls('[data-commands] .list')).toBe(true);
  expect(await scrolls('.body')).toBe(false);
});

test('in the fighting-game test, a command performed comes out as its move, and strikes the dummy @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  const view = dialog.locator('[data-view]');
  const hud = dialog.locator('[data-hud]');
  const health = async () => Number(await hud.getAttribute('data-health'));
  await expect(view).toBeVisible();
  await expect(dialog.locator('[data-unable]')).toHaveCount(0);
  await expect(view.getByRole('button', { name: 'Fullscreen' })).toBeVisible();

  // It draws the dojo, the fighter and the dummy, in many colours.
  await expect.poll(async () => colours(await shot(view)), { timeout: 15_000 }).toBeGreaterThan(60);
  await expect(hud).toHaveAttribute('data-health', '100');

  // 236P throws a Palm Flare, named over the view with its command, and it flies across the
  // stage to strike the dummy, which heals once it is left alone.
  await play(page, quarter(SQUARE));
  const callout = dialog.locator('[data-callout]');
  await expect(callout).toContainText('Palm Flare');
  await expect(callout).toContainText('236P');
  await expect.poll(health, { intervals: [50] }).toBeLessThan(100);
  await expect(hud).toHaveAttribute('data-health', '100');

  // Set to block everything, the dummy blocks the next, and loses nothing.
  const all = dialog.getByRole('button', { name: 'All', exact: true });
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await play(page, quarter(SQUARE));
  await expect.poll(() => hud.getAttribute('data-dummy'), { intervals: [50] }).toBe('block');
  await expect(hud).toHaveAttribute('data-health', '100');
});

test('in the fighting-game test, jumping over the dummy turns the fighter, and the commands with it @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  const hud = dialog.locator('[data-hud]');
  const row = (motion: string) => dialog.locator(`li[data-motion="${motion}"]`);
  await expect(hud).toHaveAttribute('data-facing', 'right');
  await expect(hud).toHaveAttribute('data-side', '1p');
  await expect(row('236').locator('.arrows')).toHaveText('↓ ↘ →');

  // Two dashes take the fighter to the dummy, each once the last is over, and a jump forward
  // takes it over, to land facing the other way.
  for (let i = 0; i < 2; i++) {
    await play(page, DASH);
    await expect(hud).toHaveAttribute('data-action', 'stand');
  }
  await play(page, [
    [
      [UP, true],
      [RIGHT, true]
    ],
    [
      [UP, false],
      [RIGHT, false]
    ]
  ]);
  await expect(hud).toHaveAttribute('data-facing', 'left');
  await expect(hud).toHaveAttribute('data-side', '2p');

  // On the 2P side forward is to the left, so the commands' arrows turn, and the quarter-circle on
  // the pad from down to right is one back: with Cross, a Pinwheel Kick.
  await expect(row('236').locator('.arrows')).toHaveText('↓ ↙ ←');
  await play(page, quarter(CROSS));
  await expect(row('214')).toContainText('214K,');
  await expect(row('236')).toHaveAttribute('data-performed', 'false');
  const callout = dialog.locator('[data-callout]');
  await expect(callout).toContainText('Pinwheel Kick');
  await expect(callout).toContainText('214K');
  await expect(dialog.getByRole('status')).toContainText('Performed 2 1 4 K, Pinwheel Kick');

  // Down held and forward, to the left, tapped twice is a dragon punch on this side, as in
  // Street Fighter: 2, 1, 2, 1 on the pad, read as 2, 3, 2, 3.
  await expect(hud).toHaveAttribute('data-action', 'stand');
  await play(page, [
    [[DOWN, true]],
    [[LEFT, true]],
    [[LEFT, false]],
    [[LEFT, true]],
    [
      [LEFT, false],
      [SQUARE, true]
    ],
    [
      [SQUARE, false],
      [DOWN, false]
    ]
  ]);
  await expect(row('623')).toContainText('623P,');
  await expect(callout).toContainText('Updraft Fist');

  // Share puts both back in the middle, the fighter facing right again.
  await play(page, tap(SHARE));
  await expect(hud).toHaveAttribute('data-facing', 'right');

  // Options pauses the game: what the pad does meanwhile is read, but not played.
  await play(page, tap(OPTIONS));
  await expect(hud.locator('[data-message]')).toHaveText('Paused. Press Options to go on.');
  await play(page, quarter(SQUARE));
  await expect(row('236')).toHaveAttribute('data-performed', 'true');
  await expect(callout).toContainText('Updraft Fist');
  await play(page, tap(OPTIONS));
  await expect(hud.locator('[data-message]')).toHaveCount(0);
});

test('in the fighting-game test, a dragon punch counts as Street Fighter reads it, even from a walk @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  const row = dialog.locator('li[data-motion="623"]');
  const found = dialog.locator('.history .found');
  const callout = dialog.locator('[data-callout]');
  await expect(row).toContainText('Not yet');

  // Forward, down and forward again, with no down-forward between: any forward will do.
  await play(page, [
    [[RIGHT, true]],
    [
      [RIGHT, false],
      [DOWN, true]
    ],
    [
      [DOWN, false],
      [RIGHT, true]
    ],
    [
      [RIGHT, false],
      [SQUARE, true]
    ],
    [[SQUARE, false]]
  ]);
  await expect(row).toContainText('623P,');
  await expect(callout).toContainText('Updraft Fist');
  await expect(found).toHaveCount(1);

  // A walk forward for most of a second, then down and down-forward: the forward held counts from
  // its last frame, so it is a dragon punch too.
  await expect(dialog.locator('[data-hud]')).toHaveAttribute('data-action', 'stand');
  const walk: [number, boolean][][] = Array.from({ length: 20 }, () => []);
  await play(page, [
    [[RIGHT, true]],
    ...walk,
    [
      [RIGHT, false],
      [DOWN, true]
    ],
    [[RIGHT, true]],
    [
      [DOWN, false],
      [RIGHT, false],
      [SQUARE, true]
    ],
    [[SQUARE, false]]
  ]);
  await expect(found).toHaveCount(2);
  await expect(found.first()).toHaveText('623P');
});

test('in the fighting-game test, light punch and light kick together throw the dummy, even one set to block @games', async ({
  page
}) => {
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  const hud = dialog.locator('[data-hud]');
  // The legend names the throw's two buttons by the pad's own labels.
  const legend = dialog.locator('[data-legend] [data-action="throw"]');
  await expect(legend).toContainText('Throw');
  await expect(legend).toContainText('□');
  await expect(legend).toContainText('✕');
  await dialog.getByRole('button', { name: 'All', exact: true }).click();

  // Two dashes take the fighter to the dummy, and Square and Cross together throw it down.
  for (let i = 0; i < 2; i++) {
    await play(page, DASH);
    await expect(hud).toHaveAttribute('data-action', 'stand');
  }
  await play(page, [
    [
      [SQUARE, true],
      [CROSS, true]
    ],
    [
      [SQUARE, false],
      [CROSS, false]
    ]
  ]);
  await expect.poll(() => hud.getAttribute('data-dummy'), { intervals: [50] }).toBe('down');
  await expect(hud).toHaveAttribute('data-health', '88');
});

test('where the browser gives no 2D canvas, the fighting-game test says so, and still reads the pad @games', async ({
  page
}) => {
  // A browser that will not make a 2D context gives the view's canvas none.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind === '2d' && this.closest('[data-view]')
        ? null
        : getContext.call(this, kind, ...rest);
    } as typeof getContext;
  });
  await fakeGamepad(page);
  await plugIn(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Fighting-game test' });
  await expect(dialog.locator('[data-unable]')).toHaveText(
    'This browser cannot draw the game here. The commands and the input history still read the controller.'
  );
  await expect(dialog.getByRole('button', { name: 'Fullscreen' })).toHaveCount(0);

  await play(page, quarter(SQUARE));
  await expect(dialog.locator('li[data-motion="236"]')).toHaveAttribute('data-performed', 'true');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
});
