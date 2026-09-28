import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,

  // The built site, served the way it is deployed, rather than the dev server. The server runs
  // `vite preview` directly: pnpm on macOS starts it in its own process group, so stopping pnpm
  // would leave it running and the test run would never end. The build takes over a minute, longer
  // than Playwright's default wait of 60 seconds.
  webServer: { command: 'pnpm build && vite preview', port: 4173, timeout: 180_000 },
  use: { baseURL: 'http://localhost:4173' },

  // `just test-e2e` runs Chromium only; `just test-e2e-all` adds WebKit and Firefox.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } }
  ]
});
