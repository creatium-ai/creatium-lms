import { expect, it, vi } from 'vitest';
import { tracker } from '../track.js';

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
