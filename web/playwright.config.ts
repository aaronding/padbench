import { defineConfig, devices } from '@playwright/test';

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

  // `just test-e2e` runs Chromium only; `just test-e2e-all` adds WebKit and Firefox. The budget
  // test reads Chromium's own counts of its main thread, and runs once the Chromium tests are
  // done, so no other test slows the page it measures. Chromium may draw WebGL, for the 3D games,
  // in software on a machine with no GPU, as a test machine may be.
  projects: [
    { name: 'chromium', use: chromium, testIgnore: /budget\.test\.ts/ },
    {
      name: 'budget',
      use: chromium,
      testMatch: /budget\.test\.ts/,
      dependencies: ['chromium']
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: /budget\.test\.ts/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: /budget\.test\.ts/ }
  ]
});
