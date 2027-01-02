import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

// Starting the server takes seconds alone, and far longer while every other test file runs.
const START_LIMIT_MS = 60_000;

// No inherited settings: if validation is skipped, creating the database fails immediately
// because DATABASE_URL is absent. No server can start or talk to an external service.
it.each([
  ['COMPANY_MAX_PEOPLE', '0', 'above 0'],
  ['COMPANY_MAX_STORAGE_MB', '1.5', 'above 0'],
  ['DB_POOL_SIZE', 'pasted-by-mistake', 'from 1 to 1000'],
  ['DB_CONNECTION_WAIT_SECONDS', 'pasted-by-mistake', 'from 1 to 300'],
  ['DB_STATEMENT_LIMIT_SECONDS', 'pasted-by-mistake', 'from 1 to 3600'],
])(
  'rejects invalid %s before opening the database',
  (setting, value, allowed) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: new URL('../../', import.meta.url),
      env: { NODE_ENV: 'test', [setting]: value },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: START_LIMIT_MS,
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(1);
    expect(result.stdout).toContain(`${setting} must be a whole number ${allowed}`);
    expect(result.stdout + result.stderr).not.toContain('DATABASE_URL');
    expect(result.stdout + result.stderr).not.toContain('pasted-by-mistake');
  },
  START_LIMIT_MS + 10_000,
);
