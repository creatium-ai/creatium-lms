import { defineConfig, devices } from '@playwright/test';

/** Against a real Compose install with an invented Google: see google-sign-in.yml. */
export default defineConfig({
  testDir: '.',
  outputDir: './out/results',
  forbidOnly: !!process.env.CI,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3000',
    ignoreHTTPSErrors: true,
    // Addresses on the way hold codes and passes, so no trace is kept.
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--host-resolver-rules=MAP accounts.google.com 127.0.0.1:8443'] },
  },
});
