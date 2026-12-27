import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveActiveCourse } from '../../_client/learner-api';
import { useSavedChoice } from '../use-saved-choice';

vi.mock('../../_client/learner-api', () => ({ saveActiveCourse: vi.fn() }));

type Answer = Awaited<ReturnType<typeof saveActiveCourse>>;
const saved = (courseId: string): Answer => ({ ok: true, data: { courseId } });
const LOST: Answer = { ok: false, failure: { code: 'offline', status: 0, requestId: null } };

/** Each save waits until the test answers it. */
const waiting: ((answer: Answer) => void)[] = [];
const answerNext = (answer: Answer) => act(async () => waiting.shift()?.(answer));
const sent = () => vi.mocked(saveActiveCourse).mock.calls.map(([courseId]) => courseId);

beforeEach(() => {
  waiting.length = 0;
  vi.mocked(saveActiveCourse).mockReset();
  vi.mocked(saveActiveCourse).mockImplementation(
    () => new Promise((resolve) => waiting.push(resolve)),
  );
});
afterEach(cleanup);

it('saves the choice, and has nothing to say about it', async () => {
  const { result } = renderHook(() => useSavedChoice(true));
  await act(async () => result.current.save('a'));
  await answerNext(saved('a'));
  expect(sent()).toEqual(['a']);
  expect(result.current.isUnsure).toBe(false);
});

it('asks nothing of an API that does not keep the choice', async () => {
  const { result } = renderHook(() => useSavedChoice(false));
  await act(async () => result.current.save('a'));
  expect(sent()).toEqual([]);
  expect(result.current.isUnsure).toBe(false);
});

it('says when the choice may not be saved, until one is', async () => {
  const { result } = renderHook(() => useSavedChoice(true));
  await act(async () => result.current.save('a'));
  await answerNext(LOST);
  expect(result.current.isUnsure).toBe(true);
  await act(async () => result.current.save('b'));
  await answerNext(saved('b'));
  expect(result.current.isUnsure).toBe(false);
});

it('sends quick picks one after another, so the last one is the one that stays', async () => {
  const { result } = renderHook(() => useSavedChoice(true));
  await act(async () => result.current.save('a'));
  await act(async () => ['b', 'c'].forEach(result.current.save));
  expect(sent()).toEqual(['a']);
  await answerNext(LOST);
  // Nobody has to hear of the first one any more, and the second one was never wanted.
  expect(result.current.isUnsure).toBe(false);
  expect(sent()).toEqual(['a', 'c']);
  await answerNext(saved('c'));
  expect(result.current.isUnsure).toBe(false);
});
