import { expect, test, type Page } from '@playwright/test';
import { HELP } from './help-words';

// The privacy test (docs/plan.md, Privacy), against the built site: every request goes to the
// page's own origin, none is a POST or carries a body, no cookie is set or sent, and no security
// policy violation happens, all while a pad plays through every part of the page.
//
// Until a recording of a real pad playing it is in shared/fixtures/recordings/ (docs/plan.md,
// Recordings), the pad is a Gamepad API one faked in the page, playing a fixed sequence:
// A B X Y Y B A, which shows the debugging details, then every button in turn, both sticks going
// round and the triggers pulled and let go, over and over, which the fighting-game test reads as
// inputs while it is open.

type Player = { connect(): void; play(): void };

async function fakePlayingPad(page: Page): Promise<void> {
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
    const set = (index: number, value: number) => {
      pad.buttons[index] = { pressed: value > 0.1, touched: value > 0, value };
    };

    // Each step is a list of buttons and how far each is pressed, played two frames apart.
    const intro: [number, number][][] = [
      ...[0, 1, 2, 3, 3, 1, 0].flatMap((index): [number, number][][] => [
        [[index, 1]],
        [[index, 0]]
      ])
    ];
    let step = 0;
    let frame = 0;
    const tick = () => {
      if (frame++ % 2 === 0) {
        if (step < intro.length) {
          for (const [index, value] of intro[step]) set(index, value);
        } else {
          const n = step - intro.length;
          const angle = n * 0.25;
          const released = (n + 16) % 17;
          const pressed = n % 17;
          if (released !== 6 && released !== 7) set(released, 0);
          if (pressed !== 6 && pressed !== 7) set(pressed, 1);
          set(6, (Math.sin(angle) + 1) / 2);
          set(7, (Math.cos(angle) + 1) / 2);
          pad.axes = [Math.cos(angle), Math.sin(angle), -Math.cos(angle), Math.sin(angle)];
        }
        pad.timestamp = performance.now();
        step++;
      }
      requestAnimationFrame(tick);
    };

    (window as unknown as { player: Player }).player = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      play() {
        requestAnimationFrame(tick);
      }
    };
  });
}

/** Opens the tester with the pad connected and playing. */
async function openPlaying(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => {
    const { player } = window as unknown as { player: Player };
    player.connect();
    player.play();
  });
  await expect(page.getByRole('heading', { name: 'Wireless Controller' })).toBeVisible();
}

test('nothing goes anywhere but the page itself, and nothing is posted or remembered by cookie', async ({
  page,
  context,
  baseURL
}) => {
  const origin = new URL(baseURL!).origin;
  type Sent = { url: string; method: string; body: string | null; cookie?: string };
  const requests: Sent[] = [];
  const cookiesSet: string[] = [];
  const violations: string[] = [];
  const reads: Promise<void>[] = [];
  // Each request as it starts, and its cookie and each response's once their headers are read. A
  // request the page starts as the test ends, as for a font its text first needs, may leave none
  // to read once the context closes.
  const ending = () => {};
  context.on('request', (request) => {
    const sent: Sent = { url: request.url(), method: request.method(), body: request.postData() };
    requests.push(sent);
    reads.push(
      request.allHeaders().then((headers) => {
        sent.cookie = headers.cookie;
      }, ending)
    );
  });
  context.on('response', (response) => {
    reads.push(
      response.headerValue('set-cookie').then((value) => {
        if (value !== null) cookiesSet.push(`${response.url()}: ${value}`);
      }, ending)
    );
  });
  await page.exposeFunction('violated', (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => {
        const { violated } = window as unknown as { violated: (text: string) => void };
        violated(`${event.effectiveDirective} ${event.blockedURI} on ${location.pathname}`);
      },
      true
    );
  });
  await fakePlayingPad(page);

  await openPlaying(page);
  // A B X Y Y B A showed the debugging details.
  await expect(page.getByRole('contentinfo').getByText('Debugging details on')).toBeVisible();

  // Every tab of the details, as the pad plays on.
  for (const name of ['Raw', 'Controller']) {
    const tab = page.getByRole('tab', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await page.getByRole('button', { name: 'Copy details' }).click();

  // The dialogs, the mode and High contrast.
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: /^Fighting game/ }).click();
  const fightingTest = page.getByRole('dialog', { name: 'Fighting-game test' });
  await expect(fightingTest).toBeVisible();
  await fightingTest.getByRole('button', { name: 'Crouch' }).click();
  await fightingTest.getByRole('button', { name: 'After first hit' }).click();
  await page.keyboard.press('Escape');
  await expect(fightingTest).toBeHidden();
  const bar = page.getByRole('contentinfo');
  for (const mode of ['Dark', 'Light', 'Auto'])
    await bar.getByRole('button', { name: mode }).click();
  await bar.getByRole('button', { name: 'High contrast' }).click();
  await bar.getByRole('button', { name: 'High contrast' }).click();
  await bar.getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('dialog', { name: 'About PadBench' })).toBeVisible();
  await page.keyboard.press('Escape');
  await bar.getByRole('link', { name: 'Private by default' }).click();
  await expect(page.getByRole('dialog', { name: 'Privacy' })).toBeVisible();
  await page.keyboard.press('Escape');
  await bar.getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  await feedback
    .getByRole('textbox', { name: 'What would you like to tell us?' })
    .fill('The left stick drifts.');
  await feedback.getByRole('button', { name: 'test details' }).click();
  await expect(feedback).toContainText('Wireless Controller');
  await page.keyboard.press('Escape');
  await expect(feedback).toBeHidden();

  // About and Privacy at their own addresses, loaded afresh.
  await openPlaying(page, '/about');
  await expect(page.getByRole('dialog', { name: 'About PadBench' })).toBeVisible();
  await openPlaying(page, '/privacy');
  await expect(page.getByRole('dialog', { name: 'Privacy' })).toBeVisible();

  // Help, loaded afresh: its home, the questions, an article and the mode there, then back. Its
  // words come from its messages, so its articles change without this test.
  await page.goto('/help');
  await page.getByRole('link', { name: HELP.help_faq_every }).click();
  await expect(page.getByRole('heading', { level: 2, name: HELP.help_faq_title })).toBeVisible();
  const article = page.getByRole('navigation', { name: HELP.help_topics }).getByRole('link').last();
  const name = (await article.textContent())!.trim();
  await article.click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  const helpBar = page.getByRole('banner');
  for (const mode of ['Dark', 'Auto']) await helpBar.getByRole('button', { name: mode }).click();
  await page.getByRole('link', { name: HELP.help_open_tester }).click();
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');

  await Promise.all(reads);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter(({ url }) => new URL(url).origin !== origin)).toEqual([]);
  expect(requests.filter(({ method, body }) => method !== 'GET' || body !== null)).toEqual([]);
  expect(requests.filter(({ cookie }) => cookie !== undefined)).toEqual([]);
  expect(cookiesSet).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(violations).toEqual([]);
});
