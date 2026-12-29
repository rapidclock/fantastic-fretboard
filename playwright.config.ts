import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4331/fantastic-fretboard/';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'rules', testMatch: 'rules.spec.ts' },
    { name: 'desktop', testIgnore: 'rules.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', testIgnore: 'rules.spec.ts', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    // a pretend Firebase on this computer, with the real rules: nothing here touches the real one
    { command: 'npm run emulators', url: 'http://127.0.0.1:9099', reuseExistingServer: !process.env.CI, gracefulShutdown: { signal: 'SIGINT', timeout: 10_000 }, timeout: 120_000 },
    { command: 'npm run preview:pretend -- --port 4331 --ignore-lock', url, reuseExistingServer: !process.env.CI },
  ],
});
