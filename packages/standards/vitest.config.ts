import { sharedProcess } from '@open-lms/config/vitest/shared-process.mjs';
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: sharedProcess(import.meta.dirname) });
