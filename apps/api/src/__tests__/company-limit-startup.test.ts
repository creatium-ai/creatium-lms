import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

// Starting the server takes seconds alone, and far longer while every other test file runs.
const START_LIMIT_MS = 60_000;

// No inherited settings: if validation is skipped, creating the database fails immediately
// because DATABASE_URL is absent. No server can start or talk to an external service.
it.each([
  ['COMPANY_MAX_PEOPLE', '0'],
  ['COMPANY_MAX_STORAGE_MB', '1.5'],
])(
  'rejects invalid %s before opening the database',
  (setting, value) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: new URL('../../', import.meta.url),
      env: { NODE_ENV: 'test', [setting]: value },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: START_LIMIT_MS,
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(1);
    expect(result.stdout).toContain(setting + ' must be a whole number above 0');
    expect(result.stdout + result.stderr).not.toContain('DATABASE_URL');
  },
  START_LIMIT_MS + 10_000,
);
