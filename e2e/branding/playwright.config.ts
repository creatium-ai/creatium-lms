import { defineConfig } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { api } from './matrix';

const root = fileURLToPath(new URL('../../', import.meta.url));
const next = createRequire(new URL('../../apps/web/package.json', import.meta.url)).resolve(
  'next/dist/bin/next',
);
const baseURL = 'http://127.0.0.1:32482';
const mock = 'http://127.0.0.1:32480';

// One active organization per server. Playwright starts and stops all three processes.
export default defineConfig({
  testDir: '.',
  testMatch: 'branding.spec.ts',
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  outputDir: '../test-results/branding',
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report/branding' }]],
  use: {
    baseURL,
    viewport: { width: 1440, height: 980 },
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    actionTimeout: 18000,
  },
  webServer: [
    {
      cwd: root,
      command: 'node e2e/mock-api/server.ts',
      env: { MOCK_API_PORT: '32480' },
      url: mock + '/__health',
    },
    {
      cwd: root + '/apps/api',
      command: 'node --import tsx test-support/branding.ts',
      url: api + '/health',
      timeout: 120000,
    },
    {
      cwd: root + '/apps/web',
      command: `node "${next}" start -H 127.0.0.1 -p 32482`,
      env: {
        API_BASE_URL: api,
        COMPANY_ADDRESSES: 'true',
        COMPANY_SIGN_UP: 'true',
        OIDC_ISSUER: mock + '/realms/lms',
        LMS_WEB_URL: baseURL,
        LEARNER_THEME: 'paper',
      },
      url: baseURL,
    },
  ],
});
