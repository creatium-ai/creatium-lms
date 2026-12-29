import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What every server action of the screens comes back with. */
export const answer = vi.fn<() => Promise<unknown>>();
export const router = { refresh: vi.fn(), push: vi.fn() };

interface Answer {
  kind: string;
  reason?: string;
}
export interface Screen {
  name: string;
  open: () => Promise<{ press: () => Promise<unknown>; leave: () => void }>;
  /** What the action says when the LMS gave it no answer. */
  unsure: Answer;
  /** What it says when nothing was changed. */
  refused: Answer;
}
interface More<T> extends Partial<Omit<Screen, 'open'>> {
  /** What is done before the change is sent: something typed, or a question opened. */
  first?: (now: T) => void;
}

const UNREACHABLE = { kind: 'unreachable' };
const REFUSED = { kind: 'refused' };
export const because = (reason: string) => ({ kind: 'refused', reason, requestId: null });

/** One screen by its hook, and what is pressed there. */
export const screenOf = <T>(
  name: string,
  use: () => T,
  press: (now: T) => Promise<unknown>,
  { unsure = UNREACHABLE, refused = REFUSED, first }: More<T> = {},
): Screen => ({
  name,
  unsure,
  refused,
  open: async () => {
    const { result, unmount } = renderHook(use);
    // It may itself ask the LMS something first, as choosing who gets a course does.
    await act(async () => first?.(result.current));
    return { press: () => press(result.current), leave: unmount };
  },
});

const lost = (): Promise<never> => Promise.reject(new Error('connection lost'));

async function leftBeforeTheAnswer(one: Screen): Promise<void> {
  let lose = (): void => undefined;
  answer.mockReturnValue(new Promise((_, reject) => (lose = () => reject(new Error('lost')))));
  const { press, leave } = await one.open();
  let pressed: Promise<unknown> = Promise.resolve();
  act(() => void (pressed = press()));
  leave();
  expect(router.refresh).not.toHaveBeenCalled();
  lose();
  await pressed;
  expect(router.refresh).toHaveBeenCalledTimes(1);
}

/** Each screen has the pages read again after a change that may have been saved. */
export function describeBackAfterNoAnswer(screens: readonly Screen[]): void {
  beforeEach(() => vi.resetAllMocks());
  afterEach(cleanup);

  describe.each(screens)(
    'after no answer to a change, Back does not show $name as it was',
    (one) => {
      it.each([
        ['the answer was lost', lost],
        ['the LMS gave none', () => Promise.resolve(one.unsure)],
      ])('when %s: the pages go when the person leaves', async (_how, comes) => {
        answer.mockImplementation(comes);
        const { press, leave } = await one.open();
        await act(press);
        // Drawn anew now, a page would lose the message about it while the LMS is down.
        expect(router.refresh).not.toHaveBeenCalled();
        leave();
        expect(router.refresh).toHaveBeenCalledTimes(1);
      });

      it('when the person left before that was known: they go as soon as it is', () =>
        leftBeforeTheAnswer(one));

      it('but they stay when nothing was changed', async () => {
        answer.mockResolvedValue(one.refused);
        const { press, leave } = await one.open();
        await act(press);
        leave();
        expect(answer).toHaveBeenCalledTimes(1);
        expect(router.refresh).not.toHaveBeenCalled();
      });
    },
  );
}
