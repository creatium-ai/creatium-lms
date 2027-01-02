import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkReadiness } from '../readiness.js';

const up = () => Promise.resolve(true);
const hangs = () => new Promise<boolean>(() => undefined);

describe('a check that never answers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['database', { database: hangs, storage: up }, { database: false, storage: true }],
    ['storage', { database: up, storage: hangs }, { database: true, storage: false }],
  ])('counts as a no from the %s after three seconds', async (_what, asked, checks) => {
    const report = vi.fn();
    void checkReadiness(asked).then(report);

    await vi.advanceTimersByTimeAsync(2999);
    expect(report).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(report).toHaveBeenCalledExactlyOnceWith({ ready: false, checks });
  });

  it('leaves no timer behind when everything answers', async () => {
    await checkReadiness({ database: up, storage: up });
    expect(vi.getTimerCount()).toBe(0);
  });
});
