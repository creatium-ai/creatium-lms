import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveAgain } from '../save-again';
import { refusal, type SendEnd } from '../send';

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

it('stops at three minutes without starting another retry', async () => {
  const send = vi.fn(async () => refusal('unreachable'));
  const finished = vi.fn();
  const saving = saveAgain({
    send,
    signal: new AbortController().signal,
    onLost: vi.fn(),
  }).then(finished);

  await vi.advanceTimersByTimeAsync(175_000);
  expect(send).toHaveBeenCalledTimes(19);
  expect(finished).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(finished).toHaveBeenCalledWith({ end: refusal('unreachable'), unsure: true });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(send).toHaveBeenCalledTimes(19);
  await saving;
});

it('uses the answer of a retry that started before the deadline', async () => {
  const answered = { ok: true, answer: 'saved' } as const;
  const started = Date.now();
  const send = vi.fn(async () => {
    if (Date.now() - started < 175_000) {
      return refusal('unreachable');
    }
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    return answered;
  });
  const finished = vi.fn();
  const saving = saveAgain({
    send,
    signal: new AbortController().signal,
    onLost: vi.fn(),
  }).then(finished);

  await vi.advanceTimersByTimeAsync(180_000);
  expect(finished).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(7_000);
  expect(finished).toHaveBeenCalledWith({ end: answered, unsure: false });
  expect(send).toHaveBeenCalledTimes(19);
  await saving;
});

it.each(['auth_unavailable', 'database_unavailable'])(
  'keeps asking after %s, which does not say whether the lost save is there',
  async (code) => {
    const answered = { ok: true, answer: 'saved' } as const;
    const send = vi
      .fn<() => Promise<SendEnd<string>>>()
      .mockResolvedValueOnce(refusal('unreachable'))
      .mockResolvedValueOnce(refusal(code))
      .mockResolvedValue(answered);
    const signal = new AbortController().signal;
    const saving = saveAgain({ send, signal, onLost: vi.fn() });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await saving).toEqual({ end: answered, unsure: false });
  },
);
