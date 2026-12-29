import { companiesToRemind, queueReminders, type Database } from '@open-lms/db';
import { beforeEach, expect, it, vi } from 'vitest';
import { fillReminders } from '../fill.js';

vi.mock('@open-lms/db', () => ({ companiesToRemind: vi.fn(), queueReminders: vi.fn() }));

const queue = { db: {} as Database, log: vi.fn() };
const go = new AbortController().signal;

beforeEach(() => vi.resetAllMocks());

it('counts discovery failure without querying other reminder work', async () => {
  vi.mocked(companiesToRemind).mockRejectedValueOnce(new Error('unavailable'));
  expect(await fillReminders(queue, go)).toBe(1);
  expect(queueReminders).not.toHaveBeenCalled();
});

it('counts a company failure and keeps queuing other companies', async () => {
  vi.mocked(companiesToRemind).mockResolvedValueOnce(['one', 'two']);
  vi.mocked(queueReminders)
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce(2);

  expect(await fillReminders(queue, go)).toBe(1);
  expect(vi.mocked(queueReminders).mock.calls.map(([, id]) => id)).toEqual(['one', 'two']);
});
