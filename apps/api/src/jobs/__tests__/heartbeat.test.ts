import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tracker } from '../track.js';

const interval = 30_000;

function gate() {
  let open = (): void => undefined;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open: () => open() };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('skips busy heartbeat ticks and resumes after a failed write without logging details', async () => {
  const work = gate();
  const write = gate();
  const beat = vi
    .fn(async () => undefined)
    .mockImplementationOnce(async () => {
      await write.wait;
      throw new Error('private database details');
    });
  const log = vi.fn();
  const track = tracker({ start: async () => 'run', beat, finish: vi.fn() }, log);
  const done = track(() => work.wait);
  await vi.advanceTimersByTimeAsync(3 * interval);
  expect(beat).toHaveBeenCalledOnce();

  write.open();
  await vi.advanceTimersByTimeAsync(interval);
  expect(log.mock.calls).toEqual([[{ level: 'warn', msg: 'background job tracking unavailable' }]]);
  expect(beat).toHaveBeenCalledTimes(2);
  work.open();
  await expect(done).resolves.toBe(true);
  await vi.advanceTimersByTimeAsync(interval);
  expect(beat).toHaveBeenCalledTimes(2);
});

it('a pending heartbeat neither holds up shutdown nor blocks the next run', async () => {
  const write = gate();
  const first = gate();
  const next = gate();
  const start = vi.fn().mockResolvedValueOnce('one').mockResolvedValueOnce('two');
  const beat = vi.fn(() => write.wait);
  const track = tracker({ start, beat, finish: vi.fn() }, vi.fn());
  const done = track(() => first.wait);
  await vi.advanceTimersByTimeAsync(interval);
  first.open();
  await done;

  const again = track(() => next.wait);
  await vi.advanceTimersByTimeAsync(2 * interval);
  expect(beat.mock.calls).toEqual([['one'], ['two']]);
  next.open();
  await again;
  write.open();
  await vi.advanceTimersByTimeAsync(interval);
  expect(beat).toHaveBeenCalledTimes(2);
});
