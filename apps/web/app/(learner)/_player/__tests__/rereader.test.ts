import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { rereader } from '../rereader';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('reads once for many asks, at the earliest time asked for', async () => {
  const read = vi.fn(async () => undefined);
  const again = rereader(read);
  again.within(10_000);
  vi.advanceTimersByTime(6000);
  again.within(10_000);
  await vi.advanceTimersByTimeAsync(4000);
  expect(read).toHaveBeenCalledTimes(1);
  again.within(10_000);
  again.within(0);
  vi.advanceTimersByTime(0);
  expect(read).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(60_000);
  expect(read).toHaveBeenCalledTimes(2);
});

/** A read whose answer comes only when the test gives it. */
function slowRead() {
  const answers: (() => void)[] = [];
  const read = vi.fn(() => new Promise<void>((resolve) => answers.push(resolve)));
  const answer = async () => {
    answers.shift()?.();
    await vi.advanceTimersByTimeAsync(0);
  };
  return { read, answer };
}

it('skips its turn while an answer is on its way, and takes the next one', async () => {
  const { read, answer } = slowRead();
  const again = rereader(read);
  again.poll();
  vi.advanceTimersByTime(0);
  again.poll();
  await answer();
  vi.advanceTimersByTime(5000);
  expect(read).toHaveBeenCalledTimes(1);
  again.poll();
  vi.advanceTimersByTime(0);
  expect(read).toHaveBeenCalledTimes(2);
});

it('waits for the answer on its way before a read that was asked for, and reads once', async () => {
  const { read, answer } = slowRead();
  const again = rereader(read);
  again.within(0);
  vi.advanceTimersByTime(0);
  again.within(0);
  vi.advanceTimersByTime(0);
  again.settle();
  vi.advanceTimersByTime(4000);
  expect(read).toHaveBeenCalledTimes(1);
  await answer();
  expect(read).toHaveBeenCalledTimes(2);
  await answer();
  expect(read).toHaveBeenCalledTimes(2);
});

it('reads on after a read that failed, and not at all for one it was stopped during', async () => {
  const read = vi.fn(() => Promise.reject(new Error('no answer')));
  const again = rereader(read);
  again.within(0);
  await vi.advanceTimersByTimeAsync(0);
  again.within(0);
  vi.advanceTimersByTime(0);
  expect(read).toHaveBeenCalledTimes(2);
  again.within(0);
  vi.advanceTimersByTime(0);
  again.stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(read).toHaveBeenCalledTimes(2);
});

it('reads twice after the content closed, and never once it is stopped', async () => {
  const read = vi.fn(async () => undefined);
  const again = rereader(read);
  again.settle();
  await vi.advanceTimersByTimeAsync(1000);
  expect(read).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(3000);
  expect(read).toHaveBeenCalledTimes(2);
  again.settle();
  again.within(5000);
  again.stop();
  vi.advanceTimersByTime(60_000);
  expect(read).toHaveBeenCalledTimes(2);
});
