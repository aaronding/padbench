import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

// Sending a pad's details (docs/plan.md, Sending a pad's details): a DualSense read through the
// Gamepad API, faked in the page, has its details copied from its Controller tab, where anyone can
// find them, and is checked control by control in its guide while it is recorded; the recording,
// its details in its header, is then shared or saved, and plays back in a fresh page through Open
// recording, its details beside it.

/** The standard layout's buttons, by the control each is. */
const STANDARD = [
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger',
  'back',
  'start',
  'left_stick',
  'right_stick',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'guide'
];

type Pad = {
  connect(): void;
  press(index: number, down: boolean): void;
  tilt(index: number, value: number): void;
};

/** A DualSense through the Gamepad API, connected once the page has loaded. */
async function connectPad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({
        pressed: false,
        touched: false,
        value: 0
      }))
    };
    let connected = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null, null, null, null]
    });
    (window as unknown as { fakePad: Pad }).fakePad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(index: number, down: boolean) {
        pad.buttons[index] = {
          pressed: down,
          touched: down,
          value: down ? 1 : 0
        };
        pad.timestamp = performance.now();
      },
      tilt(index: number, value: number) {
        pad.axes[index] = value;
        pad.timestamp = performance.now();
      }
    };
  });
  await page.goto('/');
  await page.evaluate(() => (window as unknown as { fakePad: Pad }).fakePad.connect());
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
}

function fake(page: Page) {
  return {
    press: (index: number, down: boolean) =>
      page.evaluate(
        ([index, down]) => (window as unknown as { fakePad: Pad }).fakePad.press(index, down),
        [index, down] as const
      ),
    tilt: (index: number, value: number) =>
      page.evaluate(
        ([index, value]) => (window as unknown as { fakePad: Pad }).fakePad.tilt(index, value),
        [index, value] as const
      )
  };
}

/** Opens the Raw panel and returns it. */
async function openRaw(page: Page) {
  const details = page.locator('#details');
  if (!(await details.isVisible())) {
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
  }
  await expect(details).toBeVisible();
  return page.locator('article.controller');
}

/** The pad's Raw panel, at its Help improve section. */
async function sendSection(page: Page) {
  const panel = await openRaw(page);
  return panel.locator('[data-send]');
}

/** What Copy details put on the clipboard, with Windows' line endings read as the others'. */
async function copied(page: Page, panel: Locator) {
  await panel.getByRole('button', { name: 'Copy details' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  return (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test('the Raw panel copies a pad’s details, naming the controls not seen yet', async ({ page }) => {
  await connectPad(page);
  const pad = fake(page);
  await pad.press(0, true);
  const panel = await openRaw(page);
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await pad.press(0, false);
  const text = await copied(page, panel);
  expect(text).toContain('Controller: DualSense');
  expect(text).toContain(
    'Reported id: DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
  );
  // What the Gamepad API reported, beside its id: its buttons and axes, and none of the touchpad,
  // motion or battery, which it never gives.
  expect(text).toMatch(/^Buttons and axes: \d+ buttons, \d+ axes$/m);
  expect(text).toContain('Touchpad: Not read through this source\n');
  expect(text).toContain('Motion: Not read through this source\n');
  expect(text).toContain('Battery: Not read through this source\n');
  expect(text).not.toContain('Collections: ');
  expect(text).toMatch(/^Controls seen: 1 of \d+ · chatter: /m);
  expect(text).toMatch(/^Not seen yet: .*○ \(east\)/m);
  expect(text).not.toContain('(south)');
  // What the source measures, as the Raw tab copies it, with no check yet: the polling rate
  // once, though the Gamepad API cannot measure it.
  expect(text.match(/^Polling rate: /gm)).toHaveLength(1);
  expect(text).not.toContain('Check of every control');
});

/** A browser that shares text files but not JSON lines, as Chrome does, keeping what it shared. */
async function shareTextOnly(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shared: string[] = [];
    (window as unknown as { shared: string[] }).shared = shared;
    Object.defineProperty(Navigator.prototype, 'canShare', {
      configurable: true,
      value: (data: { files?: File[] }) => (data.files ?? []).every((f) => f.type === 'text/plain')
    });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        shared.push(...data.files.map((f) => f.name));
      }
    });
  });
}

/** Saves a recording from a button, and gives its path, its name and its header. */
async function saveFrom(page: Page, button: Locator, info: TestInfo) {
  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;
  const name = file.suggestedFilename();
  const path = info.outputPath(name);
  await file.saveAs(path);
  const header = JSON.parse(readFileSync(path, 'utf8').split('\n')[0]);
  return { path, name, header };
}

/** Opens Check every control's guide from the Controller tab, and starts the check. */
async function startCheck(page: Page) {
  const section = await sendSection(page);
  await section.getByRole('button', { name: 'Check every control' }).click();
  const dialog = page.getByRole('dialog', { name: 'Check every control' });
  await expect(dialog).toContainText('PadBench asks for each control in turn');
  await dialog.getByRole('button', { name: 'Start' }).click();
  return { section, dialog };
}

test('Check every control guides the pad through each control in a dialog, and records it with its details', async ({
  page
}, info) => {
  // The debugging details shown, as the one the recording goes to has them, for Open recording.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await shareTextOnly(page);
  await connectPad(page);
  const pad = fake(page);
  const { section, dialog } = await startCheck(page);

  const asked = dialog.locator('[data-asked]');
  const progress = dialog.locator('[data-progress]');
  const ringed = dialog.locator('.pad-drawing .asked');
  await expect(progress).toHaveText(/^Step 1 of \d+$/);
  const total = Number((await progress.textContent())!.match(/of (\d+)/)![1]);
  // The notice over the stage says the pad is being recorded.
  await expect(page.locator('[data-notice="recording"] .message')).toHaveText(/^Recording /);

  // The drawing rings the first control asked for, which is skipped, as one that does not respond.
  await expect(asked).toHaveAttribute('data-asked', 'south');
  await expect(asked).toContainText('Press');
  await expect(ringed).toHaveAttribute('data-control', 'south');
  await dialog.getByRole('button', { name: 'Skip' }).click();
  await expect(progress).toHaveText(`Step 2 of ${total}`);

  // Every other control as it is asked for and ringed: a trigger is pulled, the rest pressed.
  for (let step = 2; ; step++) {
    const control = (await asked.getAttribute('data-asked'))!;
    if (control.startsWith('roll_')) break;
    const index = STANDARD.indexOf(control);
    expect(index, `${control} is a standard button`).toBeGreaterThanOrEqual(0);
    await expect(ringed).toHaveAttribute('data-control', control);
    if (control.endsWith('_trigger')) await expect(asked).toContainText('all the way');
    await pad.press(index, true);
    await expect(asked).not.toHaveAttribute('data-asked', control);
    await pad.press(index, false);
    await expect(progress).toHaveText(`Step ${step + 1} of ${total}`);
  }

  // Each stick rolled round, past halfway in all eight directions, its gate ringed.
  for (const [side, x, y] of [
    ['left', 0, 1],
    ['right', 2, 3]
  ] as const) {
    await expect(asked).toHaveAttribute('data-asked', `roll_${side}`);
    await expect(asked).toContainText(`Roll the ${side} stick round`);
    await expect(ringed).toHaveAttribute('data-stick', side);
    for (let direction = 0; direction < 8; direction++) {
      const turn = (2 * Math.PI * direction) / 8;
      await pad.tilt(x, 0.9 * Math.cos(turn));
      await pad.tilt(y, 0.9 * Math.sin(turn));
      if (direction < 7) await expect(asked).toContainText(`${direction + 1} of 8 directions`);
    }
    // The eighth direction ends the stick's step, before the stick is let go.
    await expect(dialog.locator(`[data-asked="roll_${side}"]`)).toHaveCount(0);
    await pad.tilt(x, 0);
    await pad.tilt(y, 0);
  }

  // The check is over, and its recording stopped with it.
  await expect(dialog.locator('[data-check-over]')).toContainText(
    `Check over: ${total - 1} of ${total} done. Skipped: ✕.`
  );
  await expect(page.locator('[data-notice="recording"]')).toHaveCount(0);

  // The details say how the check went.
  await dialog.getByRole('button', { name: 'Copy details' }).click();
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
  expect(text).toContain(`Check of every control: ${total - 1} of ${total} done`);
  expect(text).toContain('Skipped in the check: ✕ (south)');

  // Shared as text, since this browser shares no JSON lines.
  await dialog.getByRole('button', { name: 'Share the recording' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared))
    .toEqual([expect.stringMatching(/^padbench-gamepad-\d{8}-\d{6}\.txt$/)]);

  // Saved as JSON lines, with the pad's details and how the check went in its header.
  const { path, name, header } = await saveFrom(
    page,
    dialog.getByRole('button', { name: 'Save the recording' }),
    info
  );
  expect(name).toMatch(/^padbench-gamepad-\d{8}-\d{6}\.jsonl$/);
  expect(header).toMatchObject({
    type: 'recording',
    format: 1,
    source: 'gamepad'
  });
  expect(header.details).toContain('Controller: DualSense');
  expect(header.details).toContain(`Check of every control: ${total - 1} of ${total} done`);

  // Closed, the guide leaves what the check found, and its recording, in the Controller tab.
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(section.locator('[data-check-over]')).toContainText(
    `Check over: ${total - 1} of ${total} done.`
  );
  await expect(section.getByRole('button', { name: 'Save the recording' })).toBeVisible();

  // Opened with Open recording in a fresh page, it plays back, its details beside it.
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    `The recording ${name} has ended.`,
    { timeout: 20_000 }
  );
  await expect(page.locator('#stage [data-pad-name] .name')).toHaveText('Sony DualSense');
  const played = await openRaw(page);
  // A pad played back has nothing new to record, so no check is offered.
  await expect(played.getByRole('button', { name: 'Check every control' })).toHaveCount(0);
  await played.getByText('Details sent with the recording').click();
  await expect(played.locator('[data-recorded-details]')).toContainText(
    `Check of every control: ${total - 1} of ${total} done`
  );
});

test('Back in the check undoes its latest step, and asks for it again', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await connectPad(page);
  const pad = fake(page);
  const { dialog } = await startCheck(page);
  const asked = dialog.locator('[data-asked]');
  const progress = dialog.locator('[data-progress]');
  const back = dialog.getByRole('button', { name: 'Back' });

  // Nothing to undo before the first step is done.
  await expect(asked).toHaveAttribute('data-asked', 'south');
  await expect(back).toBeDisabled();

  // A press, then a skip: Back undoes the skip, then the press, each asked for again.
  await pad.press(STANDARD.indexOf('south'), true);
  await expect(asked).toHaveAttribute('data-asked', 'east');
  await pad.press(STANDARD.indexOf('south'), false);
  await dialog.getByRole('button', { name: 'Skip' }).click();
  await expect(progress).toHaveText(/^Step 3 of /);
  await back.click();
  await expect(asked).toHaveAttribute('data-asked', 'east');
  await expect(progress).toHaveText(/^Step 2 of /);
  await back.click();
  await expect(asked).toHaveAttribute('data-asked', 'south');
  await expect(progress).toHaveText(/^Step 1 of /);
  await expect(back).toBeDisabled();

  // What was undone counts again once it is done again.
  await pad.press(STANDARD.indexOf('south'), true);
  await expect(asked).toHaveAttribute('data-asked', 'east');
  await pad.press(STANDARD.indexOf('south'), false);
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await expect(dialog.locator('[data-check-over]')).toContainText('Check over: 1 of');
});

test('closing the guide ends the check, whose recording the Raw panel offers', async ({
  page
}, info) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await connectPad(page);
  const pad = fake(page);
  const { section, dialog } = await startCheck(page);
  const progress = dialog.locator('[data-progress]');
  await expect(progress).toHaveText(/^Step 1 of \d+$/);
  const total = Number((await progress.textContent())!.match(/of (\d+)/)![1]);
  await pad.press(0, true);
  await expect(progress).toHaveText(`Step 2 of ${total}`);
  await pad.press(0, false);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(section.locator('[data-check-over]')).toContainText(
    `Check over: 1 of ${total} done.`
  );
  await expect(page.locator('[data-notice="recording"]')).toHaveCount(0);
  const { header } = await saveFrom(
    page,
    section.getByRole('button', { name: 'Save the recording' }),
    info
  );
  expect(header.details).toContain(`Check of every control: 1 of ${total} done`);
});

test('a recording saved from Record carries the pad’s details, which its playback shows', async ({
  page
}, info) => {
  // The debugging details shown, for Open recording in the status bar of the page it plays in.
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await connectPad(page);
  const raw = await openRaw(page);
  // The Raw panel opens recordings too, beside Record, when debug details are on.
  await expect(raw.getByRole('button', { name: 'Open recording' })).toBeVisible();
  await raw.getByRole('button', { name: 'Record', exact: true }).click();
  const notice = page.locator('[data-notice="recording"]');
  const { path, name, header } = await saveFrom(
    page,
    notice.getByRole('button', { name: 'Stop and save' }),
    info
  );
  expect(header.details).toContain('Controller: DualSense');
  expect(header.details).toContain(
    'Reported id: DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
  );

  // Opened with Open recording in a fresh page, the pad played back shows them.
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    `The recording ${name} has ended.`,
    { timeout: 20_000 }
  );
  const played = await openRaw(page);
  await played.getByText('Details sent with the recording').click();
  await expect(played.locator('[data-recorded-details]')).toContainText('Controller: DualSense');
});

test('a check waits while the pad is being recorded already', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await connectPad(page);
  const raw = await openRaw(page);
  await raw.getByRole('button', { name: 'Record', exact: true }).click();
  const section = raw.locator('[data-send]');
  // The same pad, recorded from its Raw panel: one pad is recorded at a time.
  await expect(section.getByRole('button', { name: 'Check every control' })).toBeDisabled();
});

test('a pad the browser gives no standard layout is mapped by the check, which names it here and puts the map in its recording', async ({
  page
}, info) => {
  // A pad the browser only numbers: twelve buttons and seven axes, two sticks, a trigger resting
  // at its minimum and a hat resting outside -1 to 1, as Chrome gives a HID pad's hat, which is
  // read as the d-pad.
  await page.addInitScript(() => {
    const pad = {
      id: 'Generic Pad (Vendor: 1234 Product: 5678)',
      index: 0,
      connected: true,
      mapping: '',
      timestamp: 0,
      axes: [0, 0, 0, 0, -1, -1, 1.2857],
      buttons: Array.from({ length: 12 }, () => ({ pressed: false, touched: false, value: 0 }))
    };
    let connected = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null, null, null, null]
    });
    (window as unknown as { fakePad: Pad }).fakePad = {
      connect() {
        connected = true;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(index: number, down: boolean) {
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      },
      tilt(index: number, value: number) {
        pad.axes[index] = value;
        pad.timestamp = performance.now();
      }
    };
  });
  await page.goto('/');
  await page.evaluate(() => (window as unknown as { fakePad: Pad }).fakePad.connect());
  const pad = fake(page);
  const section = await sendSection(page);
  // Its buttons only numbered, as the Buttons card lists them before any press, and its left
  // stick only guessed, from its first two axes, as Chrome on Windows, which the tests' browser
  // presents itself as, numbers them by usage.
  const grid = page.locator('#stage ul.buttons');
  await expect(grid).toContainText('B0');

  await section.getByRole('button', { name: 'Check every control' }).click();
  const dialog = page.getByRole('dialog', { name: 'Check every control' });
  await expect(dialog).toContainText(
    "PadBench only guessed which of this controller's controls is which, so it maps them"
  );
  await dialog.getByRole('button', { name: 'Start' }).click();
  const asked = dialog.locator('[data-asked]');
  const ringed = dialog.locator('.pad-drawing .asked');

  // How this pad answers each step: an axis moved to a value and back, a button pressed and let
  // go, or nothing, for a step to skip. The right stick's y runs up as it is pushed down, and the
  // left trigger is an axis and the right one only clicks.
  const answers: Record<string, ['axis', number, number, number] | ['button', number] | null> = {
    push_left_right: ['axis', 0, 1, 0],
    push_left_down: ['axis', 1, 1, 0],
    push_right_right: ['axis', 2, 1, 0],
    push_right_down: ['axis', 3, -1, 0],
    south: ['button', 1],
    east: ['button', 2],
    west: ['button', 0],
    north: ['button', 3],
    left_shoulder: ['button', 4],
    right_shoulder: ['button', 5],
    left_trigger: ['axis', 4, 1, -1],
    right_trigger: ['button', 7],
    back: ['button', 8],
    start: ['button', 9],
    left_stick: ['button', 10],
    right_stick: ['button', 11]
  };
  const steps: string[] = [];
  const skipped: string[] = [];
  while ((await dialog.locator('[data-check-over]').count()) === 0) {
    await expect(asked.or(dialog.locator('[data-check-over]'))).toBeVisible();
    if ((await asked.count()) === 0) break;
    const step = (await asked.getAttribute('data-asked'))!;
    steps.push(step);
    const answer = answers[step];
    if (step.startsWith('push_')) {
      await expect(ringed).toHaveAttribute('data-stick', step.split('_')[1]);
    } else {
      await expect(ringed).toHaveAttribute('data-control', step);
    }
    if (!answer) {
      skipped.push(step);
      await dialog.getByRole('button', { name: 'Skip' }).click();
    } else if (answer[0] === 'axis') {
      await pad.tilt(answer[1], answer[2]);
      await expect(asked).not.toHaveAttribute('data-asked', step);
      await pad.tilt(answer[1], answer[3]);
    } else {
      await pad.press(answer[1], true);
      // A trigger's click answers once it is let go.
      if (step.endsWith('_trigger')) {
        await expect(grid.locator(`li[data-control="button${answer[1]}"]`)).toHaveAttribute(
          'data-pressed',
          'true'
        );
        await expect(asked).toHaveAttribute('data-asked', step);
      } else {
        await expect(asked).not.toHaveAttribute('data-asked', step);
      }
      await pad.press(answer[1], false);
    }
    await expect(asked.or(dialog.locator('[data-check-over]'))).not.toHaveAttribute(
      'data-asked',
      step
    );
  }
  // Its hat is its d-pad already, which the check asks nothing of; what the pad lacks is skipped.
  expect(steps.filter((step) => step.startsWith('dpad_'))).toEqual([]);
  expect(skipped).toEqual(['guide', 'misc1']);
  await expect(dialog.locator('[data-check-named]')).toHaveText(
    "This browser now names this controller's controls from the map."
  );

  // The details carry the map, as a record takes it, and what only an axis gave.
  const map = {
    leftx: 'axis0',
    lefty: 'axis1',
    rightx: 'axis2',
    righty: 'axis3~',
    south: 'button1',
    east: 'button2',
    west: 'button0',
    north: 'button3',
    left_shoulder: 'button4',
    right_shoulder: 'button5',
    left_trigger: 'axis4',
    right_trigger: 'button7',
    back: 'button8',
    start: 'button9',
    left_stick: 'button10',
    right_stick: 'button11'
  };
  await dialog.getByRole('button', { name: 'Copy details' }).click();
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
  expect(text).toContain(`Map from the check: ${JSON.stringify(map)}`);
  expect(text).not.toContain('Found on an axis');
  const { header, path, name } = await saveFrom(
    page,
    dialog.getByRole('button', { name: 'Save the recording' }),
    info
  );
  expect(header.details).toContain(`Map from the check: ${JSON.stringify(map)}`);
  // The header carries the map itself too, which names the pad as it plays back.
  expect(header.map).toEqual({ map });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  // This browser now names the pad's controls by the map: button 1 is the bottom face button.
  await pad.press(1, true);
  await expect(grid.locator('li[data-control="south"]')).toHaveAttribute('data-pressed', 'true');
  await pad.press(1, false);
  // A second check maps only what is left unnamed: no stick and no d-pad, so the guide button
  // first.
  await section.getByRole('button', { name: 'Check every control' }).click();
  await expect(dialog).toContainText('only numbered here, so PadBench maps them');
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(asked).toHaveAttribute('data-asked', 'guide');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Played back in a browser that has no map of its own for the pad, as the one it is sent to,
  // the recording's own map names its controls.
  await page.evaluate(() => localStorage.removeItem('padbench.controls'));
  await page.addInitScript(() => localStorage.setItem('padbench.details', '1'));
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Open recording' }).click();
  await (await chooser).setFiles(path);
  await expect(page.locator('[data-notice="playback"] .message')).toHaveText(
    `The recording ${name} has ended.`,
    { timeout: 20_000 }
  );
  await openRaw(page);
  await expect(grid.locator('li[data-control="south"]')).toBeVisible();
  await expect(grid.locator('li[data-control="button1"]')).toHaveCount(0);
});
