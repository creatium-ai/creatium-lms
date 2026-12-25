import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WAIT_MS, whyNot } from '../why-not';

const FILE = new File(['x'], 'office.png', { type: 'image/png' });
const revoke = vi.fn();

/** An image that says it has this size once it is loaded. Null: it is no picture at all. */
function imageOf(size: readonly [number, number] | null) {
  return class {
    naturalWidth = size?.[0] ?? 0;
    naturalHeight = size?.[1] ?? 0;
    onload = () => {};
    onerror = () => {};
    set src(_address: string) {
      queueMicrotask(() => (size ? this.onload() : this.onerror()));
    }
  };
}

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:x',
      revokeObjectURL: revoke,
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  ['has more pixels than a browser can hold', [30_000, 20_000], 'tooLarge'],
  ['is a damaged photo of a usual size', [4000, 3000], 'unreadable'],
  ['is not a picture', null, 'unreadable'],
] as const)('a file that %s', async (_what, size, why) => {
  vi.stubGlobal('Image', imageOf(size));
  expect(await whyNot(FILE)).toBe(why);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:x');
});

it('gives the usual words for one that never finishes loading', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Image', class {});
  const why = whyNot(FILE);
  await vi.advanceTimersByTimeAsync(WAIT_MS);
  expect(await why).toBe('unreadable');
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:x');
});
