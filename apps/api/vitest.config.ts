import { sharedProcess } from '@open-lms/config/vitest/shared-process.mjs';
import { defineConfig } from 'vitest/config';

// Tests on the real tables start an in-process Postgres, from a copy the global setup makes once.
export default defineConfig({
  test: {
    ...sharedProcess(import.meta.dirname),
    globalSetup: './src/__tests__/global-setup.ts',
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
