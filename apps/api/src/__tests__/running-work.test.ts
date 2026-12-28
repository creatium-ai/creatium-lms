import { expect, it, vi } from 'vitest';
import { runningWork } from '../running-work.js';

it('ends once all work has, also what failed and what began while it waited', async () => {
  const [first, second] = [Promise.withResolvers<string>(), Promise.withResolvers<string>()];
  const running = runningWork();
  const failing = running.follow(first.promise);
  const ended = vi.fn();
  const waited = running.ended().then(ended);
  const later = running.follow(second.promise);

  first.reject(new Error('refused'));
  await expect(failing).rejects.toThrow('refused');
  await new Promise(setImmediate);
  expect(ended).not.toHaveBeenCalled();

  second.resolve('done');
  expect(await later).toBe('done');
  await waited;
  expect(ended).toHaveBeenCalledOnce();
});

it('has nothing to wait for before any work', async () => {
  await expect(runningWork().ended()).resolves.toBeUndefined();
});
