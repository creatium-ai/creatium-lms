import { expect, it, vi } from 'vitest';
import { openTestDb } from '../../__tests__/test-db.js';
import { runJobs } from '../cli.js';
import { finishJob, startJob } from '../runs.js';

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

it('lists partial work with its failure count and refuses it for manual retry', async () => {
  const { db, close } = await openTestDb();
  try {
    const job = 'ready-made-courses';
    const runId = await startJob(db, job);
    if (!runId) {
      throw new Error('Job did not start');
    }
    await finishJob(db, job, runId, { outcome: 'partly', failures: 1 });
    const out = vi.fn<(line: string) => void>();
    const operator = {
      env: { DATABASE_URL: 'postgresql://fake@127.0.0.1:1/example' },
      out,
      readFile: () => undefined,
      connect: () => ({ db, close: async () => undefined }),
    };
    expect(await runJobs(['list'], operator)).toBe(0);
    expect(JSON.parse(out.mock.calls[0][0])).toMatchObject([
      { name: job, runId, outcome: 'partly', failures: 1 },
    ]);
    expect(await runJobs(['retry', job, runId], operator)).toBe(1);
    expect(out).toHaveBeenLastCalledWith('refused');
  } finally {
    await close();
  }
});
