import { expect, test, type Page } from '@playwright/test';

// Recognising a pad (docs/plan.md, Model matching): the model its ids or name settle, what a
// copied id presents it as, "Which pad is this?" when models fit and none is settled, remembered
// for its device key, and the search box for a pad that reports no name and no ids.

interface FakePads {
  /** Plugs in a standard pad at `slot`, named `id` as `Gamepad.id` names it. */
  connect(slot: number, id: string): void;
}

type Fakes = { fakePads: FakePads };

/** Fakes the Gamepad API in the page, with four slots of standard pads with 17 buttons. */
async function fakeGamepads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      // A new array each call, as every browser gives.
      value: () => [...slots]
    });
    (window as unknown as Fakes).fakePads = {
      connect(slot, id) {
        const pad = {
          id,
          index: slot,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        };
        slots[slot] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    };
  });
}

/** Opens the tester, and plugs in a pad once the page reads pads and knows the models. */
async function connect(page: Page, id: string): Promise<void> {
  await page.goto('/');
  await expect(page.locator('footer.status')).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate((id) => (window as unknown as Fakes).fakePads.connect(0, id), id);
}

function device(page: Page) {
  return page.getByRole('tabpanel');
}

async function openDevice(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Controller', exact: true }).click();
}

const question = (page: Page) => page.locator('[data-question="which-pad"]');

/** The chosen pad's name at the stage's head, with what is known of it under it. */
const heading = (page: Page) => page.locator('#stage [data-pad-name]');

test('a pad its ids settle is named by its model, with no question', async ({ page }) => {
  await fakeGamepads(page);
  await connect(
    page,
    'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
  );
  await expect(heading(page).locator('.name')).toHaveText('Sony DualSense');
  await openDevice(page);
  await expect(device(page).locator('dd[data-model="sony-dualsense"]')).toHaveText(
    'Sony DualSense'
  );
  // Its ids say whose they are, and the source reading it follows them, then its buttons, since
  // Chrome's Gamepad API leaves its Mute out.
  await expect(device(page).locator('dd[data-ids]')).toHaveText('054c:0ce6 (Sony DualSense)');
  const rows = await device(page).locator('section').first().locator('dt').allInnerTexts();
  expect(rows.slice(rows.indexOf('IDs'), rows.indexOf('IDs') + 3)).toEqual([
    'IDs',
    'Read through',
    'Buttons'
  ]);
  await expect(question(page)).toHaveCount(0);
  await expect(device(page).getByRole('button', { name: 'Not this pad?' })).toBeVisible();
});

test('a copied id says what the pad presents as, and asks which pad it is', async ({ page }) => {
  await fakeGamepads(page);
  // What every XInput pad presents over USB in Chrome on Linux, and GP2040-CE's XInput mode too.
  await connect(page, 'Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)');
  // The stage's heading warns what it presents as, and leaves the question to the Controller tab,
  // which its name opens.
  await expect(heading(page).locator('.about')).toHaveText(
    'Presents as Microsoft Xbox 360 Controller'
  );
  await expect(heading(page)).not.toContainText('Which pad is this?');
  await heading(page).getByRole('button', { name: 'Controller' }).click();
  await expect(device(page).locator('dd[data-presents-as]')).toHaveText(
    'Microsoft Xbox 360 Controller'
  );
  // Microsoft's ids say whose they are, not who made this pad.
  await expect(device(page).locator('dt', { hasText: 'Maker' })).toHaveCount(0);
  await expect(device(page).locator('dd[data-ids]')).toHaveText(
    '045e:028e (Microsoft Xbox 360 Controller)'
  );
  await expect(question(page)).toBeVisible();
  const offered = question(page).locator('.models button');
  await expect(offered.first()).toBeVisible();
  expect(await offered.count()).toBeLessThanOrEqual(5);
  await expect(question(page).locator('button[data-model="gp2040-ce"]')).toBeVisible();

  // The answer names the pad, in the mode it presents, and is kept for its device key; focus
  // stays in the tab, on the way to ask again.
  await question(page).locator('button[data-model="gp2040-ce"]').click();
  await expect(question(page)).toHaveCount(0);
  await expect(device(page).getByRole('button', { name: 'Not this pad?' })).toBeFocused();
  await expect(device(page).locator('dd[data-model="gp2040-ce"]')).toBeVisible();
  await expect(device(page).locator('dd[data-presents-as]')).toHaveText(
    'Microsoft Xbox 360 Controller'
  );
  await expect(device(page)).toContainText('Xbox 360 (XInput)');
  await expect(heading(page).locator('.name')).toHaveText('Open Stick Community GP2040-CE');

  await connect(page, 'Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)');
  await openDevice(page);
  await expect(device(page).locator('dd[data-model="gp2040-ce"]')).toBeVisible();

  // "Not this pad?" asks again, with what fits it and a search over every model.
  await device(page).getByRole('button', { name: 'Not this pad?' }).click();
  await expect(question(page).getByLabel('Search every model')).toBeFocused();
  await expect(question(page)).toContainText('Choose the pad this is');
  await expect(question(page).locator('button[data-model="gp2040-ce"]')).toBeVisible();
  await question(page).getByLabel('Search every model').fill('xbox 360');
  await question(page).locator('button[data-model="microsoft-xbox-360-controller"]').click();
  await expect(
    device(page).locator('dd[data-model="microsoft-xbox-360-controller"]')
  ).toBeVisible();
  // Its own ids: what it is, not what it presents as.
  await expect(device(page).locator('dd[data-presents-as]')).toHaveCount(0);
});

test('"None of these" asks no more, until asked again', async ({ page }) => {
  await fakeGamepads(page);
  await connect(page, 'Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)');
  await openDevice(page);
  await question(page).getByRole('button', { name: 'None of these' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(device(page).locator('dd[data-presents-as]')).toBeVisible();
  await device(page).getByRole('button', { name: 'Which pad is this?' }).click();
  await expect(question(page)).toBeVisible();
  // The models that fit it, not the first of every model.
  await expect(
    question(page).locator('button[data-model="microsoft-xbox-360-controller"]')
  ).toBeVisible();
});

test('a pad that reports no name and no ids is found by a search', async ({ page }) => {
  await fakeGamepads(page);
  // Chrome and Edge on Windows give an XInput pad their list lacks the name Windows gives every
  // one, and no ids.
  await connect(page, 'Xbox 360 Controller for Windows (STANDARD GAMEPAD)');
  await openDevice(page);
  await expect(question(page)).toContainText('It reports no name and no ids.');
  const search = question(page).getByLabel('Search every model');
  await search.fill('elite');
  await expect(question(page).locator('.models button')).toHaveCount(1);
  await expect(
    question(page).locator('button[data-model="microsoft-xbox-elite-series-2"]')
  ).toBeVisible();
  await search.fill('no such pad');
  await expect(question(page)).toContainText('No model matches.');
  await search.fill('dualsense');
  await question(page).locator('button[data-model="sony-dualsense"]').click();
  await expect(device(page).locator('dd[data-model="sony-dualsense"]')).toBeVisible();
  // Now known as a DualSense, it is drawn as one, which has no Layout to choose.
  await expect(page.locator('#stage .pad-drawing')).toHaveAttribute('data-skin', 'dualsense');
  await expect(page.getByRole('button', { name: 'Layout', exact: true })).toHaveCount(0);
});

test('a multi-mode board is named by its name, as presenting as the pad whose ids it borrows', async ({
  page
}) => {
  await fakeGamepads(page);
  await connect(page, 'GP2040-CE (PS4) (STANDARD GAMEPAD Vendor: 1532 Product: 0401)');
  await openDevice(page);
  await expect(device(page).locator('dd[data-model="gp2040-ce"]')).toBeVisible();
  await expect(device(page).locator('dd[data-presents-as]')).toHaveText('Razer Panthera');
  await expect(device(page)).toContainText('PlayStation 4');
  await expect(question(page)).toHaveCount(0);
  // Its PS4 mode prints PlayStation's labels; a board goes into any case, so its layout is a
  // guess, and says so.
  await expect(page.getByRole('button', { name: 'Layout', exact: true })).toHaveAttribute(
    'title',
    'Pad · PlayStation'
  );
  await expect(page.locator('[data-notice="layout"]')).toBeVisible();
});
