import { defineConfig } from 'playwright/test';

// The signed-in look at staging (M-197). It signs in with real passwords, so it records nothing:
// no trace, video or picture. The workflow uploads nothing either.
export default defineConfig({
  testDir: '.',
  outputDir: '../../../test-results/staging',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.MATLAO_STAGING_ORIGIN ?? 'https://staging.matlao.com',
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GH', timezoneId: 'Africa/Accra',
    serviceWorkers: 'block',
    actionTimeout: 20_000, navigationTimeout: 30_000,
    screenshot: 'off', trace: 'off', video: 'off',
  },
});
