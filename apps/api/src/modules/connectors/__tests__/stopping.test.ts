import { afterEach, expect, it, vi } from 'vitest';
import type * as Db from '@open-lms/db';
import { claimDueConnection, failSync, removeEndedConnections } from '@open-lms/db';
import { secretBox } from '../secret-box.js';
import { startConnectorSync } from '../sync.js';

vi.mock('@open-lms/db', async (load) => ({
  ...(await load<typeof Db>()),
  removeEndedConnections: vi.fn(async () => []),
  removeLateSignIns: vi.fn(),
  claimDueConnection: vi.fn(),
  failSync: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const start = () =>
  startConnectorSync({} as Db.Database, { box: secretBox(Buffer.alloc(32)) }, vi.fn(), 100);

it('takes no claims if stopped while cleaning up ended connections', async () => {
  vi.useFakeTimers();
  const cleanup = pending<[]>();
  vi.mocked(removeEndedConnections).mockReturnValueOnce(cleanup.promise);
  const stop = start();
  await vi.advanceTimersByTimeAsync(100);
  expect(removeEndedConnections).toHaveBeenCalledOnce();
  stop();
  cleanup.resolve([]);
  await vi.advanceTimersByTimeAsync(200);
  expect(claimDueConnection).not.toHaveBeenCalled();
  expect(removeEndedConnections).toHaveBeenCalledOnce();
});

it('finishes a claimed sync without claiming another after a stop', async () => {
  vi.useFakeTimers();
  vi.mocked(claimDueConnection).mockResolvedValueOnce({
    id: 'first',
    organisationId: 'company',
    userId: null,
    provider: 'sample',
    readyMadeClientId: null,
    claim: 'claim',
    sealedKey: 'unreadable',
    sealedWith: 'old',
  });
  const writing = pending<void>();
  vi.mocked(failSync).mockReturnValueOnce(writing.promise);
  const stop = start();
  await vi.advanceTimersByTimeAsync(100);
  expect(failSync).toHaveBeenCalledOnce();
  const claims = vi.mocked(claimDueConnection).mock.calls.length;
  stop();
  writing.resolve();
  await vi.advanceTimersByTimeAsync(200);
  expect(claimDueConnection).toHaveBeenCalledTimes(claims);
  expect(removeEndedConnections).toHaveBeenCalledOnce();
});
