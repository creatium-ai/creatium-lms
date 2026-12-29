import { randomBytes } from 'node:crypto';
import { claimDueConnection, saveSync, type Database, type DueConnection } from '@open-lms/db';
import { expect, it, vi } from 'vitest';
import { secretBox } from '../secret-box.js';
import { syncDue } from '../sync.js';

vi.mock('@open-lms/db', () => ({
  claimDueConnection: vi.fn(),
  saveSync: vi.fn(),
  SYNC_LEASE_MINUTES: 30,
}));
vi.mock('../forget-ended.js', () => ({ forgetEnded: vi.fn() }));
vi.mock('../personal.js', () => ({
  openOwn: async () => ({
    records: async function* () {
      yield* [];
    },
  }),
}));

it('keeps successful syncs when a different worker cannot claim a connection', async () => {
  const box = secretBox(randomBytes(32));
  const owner = { organisationId: 'local-company', provider: 'hubspot', userId: 'local-learner' };
  const due = {
    ...owner,
    id: 'local-connection',
    ...box.seal('fake-token', owner),
  } as DueConnection;
  vi.mocked(claimDueConnection)
    .mockResolvedValueOnce(due)
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce(undefined);
  vi.mocked(saveSync).mockResolvedValueOnce(true);
  const log = vi.fn();

  expect(await syncDue({} as Database, { box }, log, 2)).toEqual({ succeeded: 1, failed: 1 });
  expect(saveSync).toHaveBeenCalledExactlyOnceWith(expect.anything(), due, []);
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
});
