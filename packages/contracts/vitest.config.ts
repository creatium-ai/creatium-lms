import { defineConfig } from 'vitest/config';

// These files only parse values, so they can share one process and load zod once.
export default defineConfig({ test: { isolate: false } });
