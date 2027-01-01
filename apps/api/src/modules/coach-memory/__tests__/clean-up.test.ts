import { type Database } from '@open-lms/db';
import { expect, it, vi } from 'vitest';
import { cleanCoachMemory } from '../clean-up.js';

it('carries on when the database does not answer', async () => {
  const log = vi.fn();
  const db = { execute: () => Promise.reject(new Error('no answer')) } as unknown as Database;
  expect(await cleanCoachMemory(db, log)).toEqual({ succeeded: 0, failed: 1 });
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
});
