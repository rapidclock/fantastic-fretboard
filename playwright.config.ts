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
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  // serves the finished build, so run `npm run build` first
  webServer: { command: 'npx astro preview --port 4331 --ignore-lock', url, reuseExistingServer: !process.env.CI },
});
