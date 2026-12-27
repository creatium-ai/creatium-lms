import { defineConfig, devices } from '@playwright/test';

/** The journey through a real Compose install. It starts nothing: see real-install.yml. */
export default defineConfig({
  testDir: '.',
  // The install emails no codes until everything else has run.
  testIgnore: process.env.LMS_EMAIL_CODE === 'true' ? [] : ['emailed-codes.spec.ts'],
  outputDir: './out/results',
  forbidOnly: !!process.env.CI,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    // A button that is not there fails here, and not after the whole time of the test.
    actionTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
