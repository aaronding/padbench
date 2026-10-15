import { defineConfig, devices } from '@playwright/test';

/** What each browser's project leaves to others: the budget test, which has a project of its own,
 * and the checklist's check, a unit test of tests/checklist.ts, which Vitest runs. */
const elsewhere = [/budget\.test\.ts/, /checklist\.test\.ts/];

const chromium = {
  ...devices['Desktop Chrome'],
  launchOptions: { args: ['--enable-unsafe-swiftshader'] }
};

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,

  // The built site, served the way it is deployed, rather than the dev server. The server runs
  // `vite preview` directly: pnpm on macOS starts it in its own process group, so stopping pnpm
  // would leave it running and the test run would never end. The build takes over a minute, longer
  // than Playwright's default wait of 60 seconds.
  webServer: { command: 'pnpm build && vite preview', port: 4173, timeout: 180_000 },
  use: { baseURL: 'http://localhost:4173' },

  // A game's dialog shows once its chunk is in and it has built its scene, with WebGL drawn in
  // software. That takes about a second alone, and past Playwright's usual five beside the other
  // workers doing the same, so an assertion waits three times as long. A test that expects
  // something to stay away passes at once, and one that gives its own time keeps it.
  expect: { timeout: 15_000 },

  // `just test-e2e` runs Chromium only; `just test-e2e-all` adds WebKit and Firefox. The games'
  // tests, tagged @games, draw WebGL in software on a machine with no GPU, as a test machine may
  // be, which takes every core they can get: beside each other they open their dialogs too slowly
  // and starve the rest. So their project has one worker, and no more than one of them runs at a
  // time. The budget test reads Chromium's own counts of its main thread, and runs once the
  // Chromium tests are done, so no other test slows the page it measures.
  projects: [
    { name: 'chromium', use: chromium, testIgnore: elsewhere, grepInvert: /@games/ },
    { name: 'games', use: chromium, testIgnore: elsewhere, grep: /@games/, workers: 1 },
    {
      name: 'budget',
      use: chromium,
      testMatch: /budget\.test\.ts/,
      dependencies: ['chromium', 'games']
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: elsewhere },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: elsewhere }
  ]
});
