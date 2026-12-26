import { defineConfig } from '@playwright/test';
import main from '../playwright.config';
import { PAGE_SIZE } from './sample-home';

const servers = [main.webServer ?? []].flat();

/** Takes the sample pictures of Admin > Brand: see docs/learner-themes.md. */
export default defineConfig({
  testDir: '.',
  testMatch: 'take.spec.ts',
  workers: 1,
  timeout: 120_000,
  outputDir: '../test-results/look-previews',
  reporter: 'list',
  use: {
    baseURL: main.use?.baseURL,
    // Taken larger than the picture is, so the small words in it are sharp.
    viewport: PAGE_SIZE,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  },
  // Only the mock API and the web app: the front page and Google are not in the pictures.
  webServer: servers.slice(0, 2),
});
