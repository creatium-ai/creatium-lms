import type * as fs from 'node:fs/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startOldUploadSweep } from '../old-uploads.js';

const hour = 60 * 60 * 1000;
const scan = vi.hoisted(() => vi.fn());
vi.mock('node:fs/promises', async (original) => ({
  ...(await original<typeof fs>()),
  readdir: scan,
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  scan.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
});

function holdScan() {
  let release = (): void => undefined;
  scan.mockReturnValueOnce(new Promise<never[]>((resolve) => (release = () => resolve([]))));
  return release;
}

it('skips busy ticks, reports a failed scan and retries on the next hour', async () => {
  const log = vi.fn();
  const release = holdScan();
  const stop = startOldUploadSweep(log);
  try {
    expect(scan).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2 * hour);
    expect(scan).toHaveBeenCalledOnce();
    release();
    scan.mockRejectedValueOnce(new Error('temporary read failure'));
    await vi.advanceTimersByTimeAsync(hour);
    expect(scan).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'warn', msg: 'old uploads not looked for' }),
    );
    await vi.advanceTimersByTimeAsync(hour);
    expect(scan).toHaveBeenCalledTimes(3);
  } finally {
    release();
    await stop();
  }
});

it('every stop waits for the active scan and cancels future ticks', async () => {
  const release = holdScan();
  const stop = startOldUploadSweep(vi.fn());
  const drained = vi.fn();
  const both = [stop(), stop()].map((done) => Promise.resolve(done).then(drained));
  try {
    await vi.advanceTimersByTimeAsync(hour);
    expect(drained).not.toHaveBeenCalled();
  } finally {
    release();
    await Promise.all(both);
  }
  expect(drained).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(hour);
  expect(scan).toHaveBeenCalledOnce();
});
