import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

// Next's own helper for testing the proxy patches `require`, which only plain Node allows.
const NEEDS_PLAIN_NODE = ['__tests__/proxy.test.ts'];

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The real package throws outside a React Server Components build.
    alias: { 'server-only': fileURLToPath(new URL('./test/server-only.ts', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    // As in the other packages: a busy CI runner needs several times longer than a laptop.
    testTimeout: 30_000,
    setupFiles: ['./vitest.setup.ts'],
    // The design system ships TypeScript source, so Vite has to transform it.
    server: { deps: { inline: ['@open-lms/maker-ui'] } },
    // The `pages` project gives each file a browser page of its own inside a process that is kept,
    // which costs far less than a process per file. A lone worker would give every file the same
    // page, so there are always two or more. A process that has grown past the limit is replaced.
    maxWorkers: Math.max(2, availableParallelism() - 1),
    vmMemoryLimit: '500MB',
    projects: [
      {
        extends: true,
        test: {
          name: 'pages',
          pool: 'vmForks',
          exclude: [...configDefaults.exclude, ...NEEDS_PLAIN_NODE],
        },
      },
      { extends: true, test: { name: 'node', environment: 'node', include: NEEDS_PLAIN_NODE } },
    ],
  },
});
