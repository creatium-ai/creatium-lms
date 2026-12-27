import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import type { ClientResult } from '../../_client/learner-api';
import { useLive } from '../use-live';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});

const ended: ClientResult<Lessons> = {
  ok: false,
  failure: { code: 'access_ended', status: 403, requestId: null },
};
/** Two lessons, and how far the first one is. Other pages show the states only. */
interface Lessons {
  first: 'started' | 'completed';
  next: 'locked' | 'open';
  seconds: number;
}
const BEGUN: Lessons = { first: 'started', next: 'locked', seconds: 0 };
const DONE: Lessons = { first: 'completed', next: 'open', seconds: 0 };
const read = vi.fn<() => Promise<ClientResult<Lessons>>>();
const rendered = () =>
  renderHook(() => useLive(BEGUN, read, ({ first, next }) => `${first} ${next}`));
const live = () => rendered().result;
const ok = (data: Lessons): ClientResult<Lessons> => ({ ok: true, data });
/** What the answer to a finish or to a save says: of the first lesson only. */
const finished = (now: Lessons): Lessons => ({ ...now, first: 'completed' });
const savedAt =
  (seconds: number) =>
  (now: Lessons): Lessons => ({ ...now, seconds });

beforeEach(() => {
  resetNavigation();
  read.mockReset();
});
afterEach(() => vi.restoreAllMocks());

/** Asks for a read whose answer comes later, and gives the way to let it come. */
async function askedNow(result: ReturnType<typeof live>) {
  let come: (answer: ClientResult<Lessons>) => void = () => undefined;
  read.mockReturnValueOnce(new Promise((resolve) => (come = resolve)));
  await act(async () => void result.current.refresh());
  return (answer: ClientResult<Lessons>) => act(async () => come(answer));
}

describe('what is on screen, when answers cross', () => {
  it('keeps a finish that came after the question', async () => {
    const result = live();
    const come = await askedNow(result);
    act(() => result.current.change(finished));
    await come(ok(BEGUN));
    expect(result.current.now.first).toBe('completed');
  });

  it('takes the rest of an answer that a save has overtaken, without asking again', async () => {
    const result = live();
    const come = await askedNow(result);
    act(() => result.current.change(savedAt(5)));
    act(() => result.current.change(savedAt(10)));
    await come(ok(DONE));
    expect(result.current.now).toEqual({ ...DONE, seconds: 10 });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps the answer to the later of two questions', async () => {
    const result = live();
    const first = await askedNow(result);
    const second = await askedNow(result);
    await second(ok(DONE));
    await first(ok(BEGUN));
    expect(result.current.now).toEqual(DONE);
  });

  it('shows a finish that was taken back since, at the next read', async () => {
    const result = live();
    act(() => result.current.change(finished));
    const come = await askedNow(result);
    await come(ok(BEGUN));
    expect(result.current.now).toEqual(BEGUN);
  });

  it('says that the access has ended, also when a save came meanwhile', async () => {
    const result = live();
    const come = await askedNow(result);
    act(() => result.current.change(savedAt(5)));
    await come(ended);
    expect(result.current.midway?.kind).toBe('access_ended');
  });
});

describe('an answer that comes after the learner has left', () => {
  it('drops the pages kept for Back when they show something else now', () => {
    const { result, unmount } = rendered();
    unmount();
    act(() => result.current.change(finished));
    act(() => result.current.change(finished));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves the next page alone when they show the same', () => {
    const { result, unmount } = rendered();
    unmount();
    act(() => result.current.change(savedAt(5)));
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it('drops them once for a finish that was already on screen', () => {
    const { result, unmount } = rendered();
    act(() => result.current.change(finished));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    unmount();
    act(() => result.current.change(savedAt(5)));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });
});
