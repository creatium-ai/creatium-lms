import { randomBytes } from 'node:crypto';
import {
  claimDueConnection,
  isStillClaimed,
  saveSync,
  type Database,
  type DueConnection,
} from '@open-lms/db';
import { beforeEach, expect, it, vi } from 'vitest';
import { secretBox } from '../secret-box.js';
import { syncDue } from '../sync.js';

vi.mock('@open-lms/db', () => ({
  claimDueConnection: vi.fn(),
  isStillClaimed: vi.fn(),
  removeLateSignIns: vi.fn(),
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

beforeEach(() => vi.resetAllMocks());

it.each([true, false])(
  'preserves one claim error and counts a sync only if its claim is current (%s)',
  async (current) => {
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
    vi.mocked(isStillClaimed).mockResolvedValueOnce(current);
    vi.mocked(saveSync).mockResolvedValueOnce(true);
    const log = vi.fn();

    expect(await syncDue({} as Database, { box }, log, 2)).toEqual({
      succeeded: Number(current),
      failed: 1,
    });
    if (current) {
      expect(saveSync).toHaveBeenCalledExactlyOnceWith(expect.anything(), due, []);
    } else {
      expect(saveSync).not.toHaveBeenCalled();
    }
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
  },
);
