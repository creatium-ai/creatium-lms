import { expect, it, vi } from 'vitest';
import { runJobs } from '../cli.js';

it('rejects an unknown job or bad observed ID before connecting', async () => {
  const operator = { env: {}, out: vi.fn(), readFile: vi.fn(), connect: vi.fn() };
  expect(await runJobs(['retry', 'other', crypto.randomUUID()], operator)).toBe(2);
  expect(await runJobs(['retry', 'mail', 'stale'], operator)).toBe(2);
  expect(operator.connect).not.toHaveBeenCalled();
});
