import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveAgain } from '../save-again';
import { refusal } from '../send';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('stops asking once the page is left, and does not say that it was lost', async () => {
  const page = new AbortController();
  const send = vi.fn(async () => refusal('unreachable'));
  const onLost = vi.fn();
  const saving = saveAgain({ send, signal: page.signal, onLost });
  await vi.advanceTimersByTimeAsync(16_000);
  expect(send).toHaveBeenCalledTimes(3);
  page.abort();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(send).toHaveBeenCalledTimes(3);
  expect(await saving).toMatchObject({ unsure: true });
  expect(onLost).toHaveBeenCalledTimes(1);

  const left = vi.fn();
  await saveAgain({ send, signal: page.signal, onLost: left });
  expect(send).toHaveBeenCalledTimes(4);
  expect(left).not.toHaveBeenCalled();
});
