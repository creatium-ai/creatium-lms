import { setImmediate } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { stopAll } from '../stop-all.js';

it.each(['throws', 'rejects'])('drains every job when a stop %s', async (failure) => {
  const error = new Error('stop failed');
  const fail = () => {
    if (failure === 'throws') {
      throw error;
    }
    return Promise.reject(error);
  };
  let finish = (): void => undefined;
  const round = new Promise<void>((resolve) => (finish = resolve));
  const busy = vi.fn(() => round);
  const idle = vi.fn(() => undefined);
  const settled = vi.fn();

  const stopped = stopAll([fail, busy, idle]);
  const observed = stopped.then(settled, settled);
  expect(busy).toHaveBeenCalledOnce();
  expect(idle).toHaveBeenCalledOnce();
  await setImmediate();
  expect(settled).not.toHaveBeenCalled();

  finish();
  await observed;
  await expect(stopped).rejects.toBe(error);
});
