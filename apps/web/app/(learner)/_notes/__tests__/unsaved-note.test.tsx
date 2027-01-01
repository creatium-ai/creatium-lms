import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { learnerNote } from '../../../../test/notes';
import { renderInTheme } from '../../../../test/render';
import { createNote } from '../../_client/notes';
import { UnsavedNote } from '../UnsavedNote';
import { useNoteEditor } from '../use-note-editor';

vi.mock('../../_client/notes', () => ({
  createNote: vi.fn(),
  changeNote: vi.fn(),
  readNote: vi.fn(),
}));

const TITLE = 'Your note is not saved';
const kept: typeof createNote = async ({ id, text, atSeconds }) => ({
  ok: true,
  data: learnerNote({ id, text, atSeconds }),
});
const refused = (status: number) => ({
  ok: false as const,
  failure: { code: 'x', status, requestId: null },
});
const settle = (ms = 1000) => act(() => vi.advanceTimersByTimeAsync(ms));
const asksBeforeClosing = () =>
  !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

/** Writes in a field, and goes somewhere else in the app. */
async function leaveWith(text: string) {
  const heard = { onKept: vi.fn(), onDone: vi.fn(), onGone: vi.fn() };
  const field = renderHook(() => useNoteEditor({ place: { courseId: COURSE_ID }, ...heard }));
  act(() => field.result.current.write(text));
  field.unmount();
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(createNote).mockReset().mockImplementation(kept);
  renderInTheme(<UnsavedNote />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('says nothing when all parts are saved', async () => {
  await leaveWith('a'.repeat(4001));
  expect(createNote).toHaveBeenCalledTimes(3);
  expect(screen.queryByText(TITLE)).toBeNull();
  expect(asksBeforeClosing()).toBe(false);
});

it('shows the words that no note took, and why, until the person closes it', async () => {
  vi.mocked(createNote).mockImplementationOnce(kept).mockResolvedValueOnce(refused(409));
  await leaveWith(`${'a'.repeat(2000)}The end`);
  expect(screen.getByText(TITLE)).toBeTruthy();
  expect(screen.getByText('The end')).toBeTruthy();
  expect(screen.getByText(/^You have 500 notes/)).toBeTruthy();
  expect(asksBeforeClosing()).toBe(true);
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);
  await settle();
  expect(screen.queryByText('The end')).toBeNull();
  expect(asksBeforeClosing()).toBe(false);
});

it('asks before the page closes while a part is still tried again', async () => {
  vi.mocked(createNote).mockResolvedValueOnce(refused(503));
  await leaveWith('a'.repeat(2001));
  expect(asksBeforeClosing()).toBe(true);
  expect(screen.queryByText(TITLE)).toBeNull();
  await settle(2000);
  expect(createNote).toHaveBeenCalledTimes(3);
  expect(asksBeforeClosing()).toBe(false);
});
