import { expect, it, vi } from 'vitest';
import { pollJob, tracker } from '../track.js';

it('reports a partial result and carries on when tracking fails', async () => {
  const work = vi.fn(async () => ({ succeeded: 2, failed: 1 }));
  const store = { start: vi.fn(async () => 'one'), beat: vi.fn(), finish: vi.fn() };
  const log = vi.fn();
  const track = tracker(store, log);
  await track(work);
  expect(store.finish).toHaveBeenCalledWith('one', { outcome: 'partly', failures: 1 });
  store.start.mockRejectedValueOnce(new Error('private database details'));
  await track(work);
  expect(work).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledWith({ level: 'warn', msg: 'background job tracking unavailable' });
});

it('does no work on a retry poll without a claim', async () => {
  const work = vi.fn();
  const store = { start: vi.fn(async () => null), beat: vi.fn(), finish: vi.fn() };
  await tracker(store, vi.fn())(work, true);
  expect(work).not.toHaveBeenCalled();
});

function overlappingPoll() {
  const checked = Promise.withResolvers<boolean>();
  const work = vi.fn((retry: boolean) => (retry ? checked.promise : Promise.resolve(true)));
  const stop = pollJob({
    name: 'old-mail',
    log: vi.fn(),
    work,
    immediate: false,
    everyMs: 61_000,
    retryEveryMs: 60_000,
  });
  return { checked, work, stop };
}

it.each([false, true])(
  'runs a missed scheduled sweep only when the overlapping retry had no work (%s)',
  async (claimed) => {
    vi.useFakeTimers();
    const { checked, work, stop } = overlappingPoll();
    try {
      await vi.advanceTimersByTimeAsync(61_000);
      expect(work.mock.calls).toEqual([[true]]);
      checked.resolve(claimed);
      await vi.advanceTimersByTimeAsync(0);
      expect(work.mock.calls).toEqual(claimed ? [[true]] : [[true], [false]]);
    } finally {
      checked.resolve(claimed);
      await stop();
      vi.useRealTimers();
    }
  },
);

it('drains a pending retry check without starting its queued sweep after stop', async () => {
  vi.useFakeTimers();
  const { checked, work, stop } = overlappingPoll();
  try {
    await vi.advanceTimersByTimeAsync(61_000);
    expect(work.mock.calls).toEqual([[true]]);

    const drained = vi.fn();
    const stopping = Promise.resolve(stop()).then(drained);
    await vi.advanceTimersByTimeAsync(0);
    expect(drained).not.toHaveBeenCalled();

    checked.resolve(false);
    await stopping;
    await vi.advanceTimersByTimeAsync(122_000);
    expect(drained).toHaveBeenCalledOnce();
    expect(work.mock.calls).toEqual([[true]]);
  } finally {
    checked.resolve(false);
    await stop();
    vi.useRealTimers();
  }
});
