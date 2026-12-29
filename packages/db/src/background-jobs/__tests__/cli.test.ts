import { expect, it, vi } from 'vitest';
import { runJobs } from '../cli.js';

it.each([
  ['other', '00000000-0000-4000-8000-000000000001'],
  ['mail', 'stale'],
])('rejects invalid retry arguments (%s, %s) before connecting', async (job, runId) => {
  const operator = {
    env: { DATABASE_URL: 'postgresql://fake@127.0.0.1:1/example' },
    out: vi.fn(),
    readFile: vi.fn(),
    connect: vi.fn(),
  };
  expect(await runJobs(['retry', job, runId], operator)).toBe(2);
  expect(operator.out).toHaveBeenCalledExactlyOnceWith(
    'Use db:jobs list or db:jobs retry <job> <run-id>.',
  );
  expect(operator.connect).not.toHaveBeenCalled();
});
