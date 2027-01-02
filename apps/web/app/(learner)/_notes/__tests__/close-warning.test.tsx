import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { learnerNote } from '../../../../test/notes';
import { changeNote, createNote } from '../../_client/notes';
import { useNoteEditor } from '../use-note-editor';

vi.mock('../../_client/notes', () => ({
  createNote: vi.fn(),
  changeNote: vi.fn(),
  readNote: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const asksBeforeClosing = () =>
  !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

it('asks before the page closes with words that are not in the request on its way', async () => {
  type Answer = Awaited<ReturnType<typeof createNote>>;
  let arrive: (answer: Answer) => void = () => undefined;
  vi.mocked(createNote).mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  vi.mocked(changeNote).mockResolvedValue({
    ok: true,
    data: learnerNote({ text: 'One two', version: 2 }),
  });
  const done = { onKept: vi.fn(), onDone: vi.fn(), onGone: vi.fn() };
  const { result } = renderHook(() => useNoteEditor({ place: { courseId: COURSE_ID }, ...done }));
  act(() => result.current.write('One'));
  // These go by themselves while the page closes.
  expect(asksBeforeClosing()).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(createNote).toHaveBeenCalledOnce();
  expect(asksBeforeClosing()).toBe(false);

  act(() => result.current.write('One two'));
  expect(asksBeforeClosing()).toBe(true);

  await act(async () => arrive({ ok: true, data: learnerNote({ text: 'One', version: 1 }) }));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(changeNote).toHaveBeenCalledOnce();
  expect(asksBeforeClosing()).toBe(false);
});
