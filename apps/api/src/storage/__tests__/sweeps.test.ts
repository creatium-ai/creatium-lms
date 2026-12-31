import { expect, it, vi } from 'vitest';
import { startStorageSweeps } from '../sweeps.js';

const nothing = () => undefined;

it('ends the wait for the bucket when told to stop, and starts no sweep after it', async () => {
  const setup = Promise.withResolvers<void>();
  const start = vi.fn(() => []);
  let told: AbortSignal | undefined;
  const stop = startStorageSweeps((signal) => {
    told = signal;
    return setup.promise;
  }, start);

  const stopped = stop();
  expect(told?.aborted).toBe(true);
  setup.resolve();
  await stopped;

  expect(start).not.toHaveBeenCalled();
});

it('stops every sweep at once and waits for the round one of them is in', async () => {
  const round = Promise.withResolvers<void>();
  const [idle, busy] = [vi.fn(nothing), vi.fn(() => round.promise)];
  const start = vi.fn(() => [busy, idle]);
  const stop = startStorageSweeps(() => Promise.resolve(), start);
  await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());

  const drained = vi.fn();
  const stopped = stop().then(drained);
  await vi.waitFor(() => expect(idle).toHaveBeenCalledOnce());
  expect(busy).toHaveBeenCalledOnce();
  expect(drained).not.toHaveBeenCalled();

  round.resolve();
  await stopped;
  expect(drained).toHaveBeenCalledOnce();
});
