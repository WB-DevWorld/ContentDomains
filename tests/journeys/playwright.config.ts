import { defineConfig } from 'playwright/test';
import { ORIGIN } from './stack/ports.mjs';

// Safari on an iPhone runs WebKit, not Chromium. MATLAO_JOURNEYS_BROWSER=webkit runs the same journeys in it.
const browserName = process.env.MATLAO_JOURNEYS_BROWSER === 'webkit' ? 'webkit' : 'chromium';

// The journeys Matlao must never break (M-176); README.md lists them.
export default defineConfig({
  testDir: '.',
  testIgnore: 'staging/**', // Needs real accounts; it has a config of its own.
  outputDir: '../../test-results',
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  // No retries: a journey that only sometimes works is broken for the people it fails.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: ORIGIN,
    browserName,
    // The phone most members hold: narrow, touch, and a small screen.
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GH', timezoneId: 'Africa/Accra',
    // The app's own worker would answer some requests itself and hide a fault from the test.
    serviceWorkers: 'block',
    actionTimeout: 15_000,
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
  // WebKit gives back little memory until its browser closes: one long run filled a 16 GB machine and the last
  // journeys ran out of time. Each part starts with new browsers.
  ...(browserName === 'webkit' && { projects: ['a-e', 'f-o', 'p-q', 'r-z'].map(part => ({ name: 'webkit ' + part, testMatch: new RegExp(`/[${part}][^/]*\\.spec\\.ts$`) })) }),
  webServer: {
    command: 'node stack/start.mjs',
    url: ORIGIN + '/api/health/ready',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000, stdout: 'ignore', stderr: 'pipe', gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});
