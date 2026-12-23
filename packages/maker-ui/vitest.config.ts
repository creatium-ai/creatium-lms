import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    environment: 'jsdom',
    // Each file gets a browser page of its own inside a process that is kept, which costs far less
    // than a process per file. A lone worker would give every file the same page, so there are
    // always two or more. A process that has grown past the limit is replaced.
    pool: 'vmForks',
    maxWorkers: Math.max(2, availableParallelism() - 1),
    vmMemoryLimit: '500MB',
    // CI runners are slower than a laptop; the axe scans render every example.
    testTimeout: 20_000,
    include: [
      'src/**/__tests__/**/*.test.{ts,tsx}',
      'playground/src/**/__tests__/**/*.test.{ts,tsx}',
      'scripts/**/__tests__/**/*.test.ts',
    ],
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/__tests__/**', 'src/**/*.d.ts', 'src/**/index.ts'],
      reporter: ['text', 'json-summary', 'html'],
      thresholds: { lines: 90 },
    },
  },
});
