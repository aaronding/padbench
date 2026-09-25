import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,

  // The built site, served the way it is deployed, rather than the dev server.
  webServer: { command: 'pnpm build && pnpm preview', port: 4173 },
  use: { baseURL: 'http://localhost:4173' },

  // `just test-e2e` runs Chromium only; `just test-e2e-all` adds WebKit and Firefox.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } }
  ]
});
