import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  retries: 0,
  // Bound CI concurrency by the runner CPUs; keep local runs small.
  workers: process.env.CI ? Math.max(2, Math.min(4, availableParallelism())) : 2,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'quality/browser-results.json' }]
  ],
  use: {
    // Optional installed browser for local checks; CI keeps bundled Chromium.
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    // On CI keep the action trace and the separate failure screenshot.
    // Avoid recording the whole DOM and a filmstrip for every passing test.
    trace: process.env.CI && process.env.OQQ_FULL_TRACE !== '1'
      ? {mode:'retain-on-failure', snapshots:false, screenshots:false}
      : 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Avoid encoding 1,200 videos on the shared runner. Keep the trace
    // and screenshot for every failure. Local runs still retain video.
    video: process.env.CI && process.env.OQQ_VIDEO !== '1' ? 'off' : 'retain-on-failure'
  },
  webServer: {
    command: 'python3 tests/serve.py',
    url: 'http://127.0.0.1:4173/applications/ouquandqui/',
    reuseExistingServer: false,
    timeout: 20_000
  },
  projects: [
    { name: 'desktop-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'tablet-768', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'mobile-390', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 } },
    { name: 'mobile-360', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 }, deviceScaleFactor: 1 } }
  ]
});
