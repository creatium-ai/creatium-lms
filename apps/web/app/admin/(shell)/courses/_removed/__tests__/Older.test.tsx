import type { RemovedItem } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { itemId } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { REMOVED_COPY as C } from '../copy';
import type { PageResult, RemovedView } from '../load';
import { RemovedLessons } from '../RemovedLessons';

const actions = vi.hoisted(() => ({ restoreLessonAction: vi.fn(), olderLessonsAction: vi.fn() }));
vi.mock('../actions', () => actions);

/** Lesson 9 was removed last, lesson 1 first. */
const lesson = (n: number): RemovedItem => ({
  ...{ id: itemId(n), title: `Lesson ${n}`, kind: 'page', started: false },
  removedAt: `2024-11-0${n}T10:00:00.000Z`,
  removal: `2024-11-0${n}T10:00:00.000000Z`,
  keptUntil: `2024-12-0${n}T10:00:00.000Z`,
});
const view = (next: string | null, ...numbers: number[]): RemovedView => ({
  lessons: numbers.map(lesson),
  next,
});
const older = (...given: Parameters<typeof view>): PageResult => ({
  kind: 'read',
  page: view(...given),
});
const removed = (first: RemovedView) => (
  <RemovedLessons courseId={COURSE_ID} isLive={false} view={first} />
);
const dialog = () => within(screen.getByRole('dialog'));
const button = (name: string) => dialog().getByRole('button', { name });
const names = () =>
  dialog()
    .getAllByRole('heading', { level: 3 })
    .map(({ textContent }) => textContent?.replace('Lesson ', ''))
    .join();
const press = (name: string) => userEvent.click(button(name));
async function open(first: RemovedView) {
  const shown = renderInTheme(removed(first));
  await userEvent.click(screen.getByRole('button', { name: C.title }));
  return shown;
}

beforeEach(() => {
  vi.resetAllMocks();
  actions.restoreLessonAction.mockResolvedValue({ kind: 'restored', module: 'Practice' });
});
afterEach(cleanup);

describe('older removed lessons', () => {
  it('have no button when all of them are there', async () => {
    await open(view(null, 9));
    expect(dialog().queryByRole('button', { name: C.more })).toBeNull();
  });

  it('are put under those shown, for as long as there are more', async () => {
    actions.olderLessonsAction.mockResolvedValueOnce(older('b', 7, 6));
    await open(view('a', 9, 8));
    await press(C.more);
    await waitFor(() => expect(names()).toBe('9,8,7,6'));
    expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, 'a');
    expect(document.activeElement).toBe(button(C.more));
    expect(dialog().getByText('4 lessons shown.')).toBeTruthy();

    actions.olderLessonsAction.mockResolvedValueOnce(older(null, 5));
    await press(C.more);
    await waitFor(() => expect(names()).toBe('9,8,7,6,5'));
    expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, 'b');
  });

  it('are asked for once while the button waits', async () => {
    let answer: (result: PageResult) => void = () => undefined;
    actions.olderLessonsAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open(view('a', 9));
    await press(C.more);
    expect(button(C.more).getAttribute('aria-busy')).toBe('true');
    expect(button('Restore Lesson 9').getAttribute('aria-busy')).toBeNull();
    await press(C.more);
    expect(actions.olderLessonsAction).toHaveBeenCalledTimes(1);
    act(() => answer(older(null, 8)));
    await waitFor(() => expect(names()).toBe('9,8'));
  });

  it.each([
    ['no answer came', () => Promise.reject(new Error('offline')), /Check your connection/],
    [
      'the LMS could not read them',
      () => Promise.resolve({ kind: 'failed', requestId: 'r-1' }),
      /Reference r-1/,
    ],
  ])('can be asked for again when %s, and the rows stay', async (_when, answer, text) => {
    actions.olderLessonsAction.mockImplementationOnce(answer);
    await open(view('a', 9, 8));
    await press(C.more);
    expect((await dialog().findByText(text)).closest('[role="alert"]')).toBeTruthy();
    expect(names()).toBe('9,8');
    expect(document.activeElement).toBe(button(C.again));

    actions.olderLessonsAction.mockResolvedValueOnce(older(null, 7));
    await press(C.again);
    await waitFor(() => expect(names()).toBe('9,8,7'));
    expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, 'a');
    expect(dialog().queryByText(text)).toBeNull();
  });
});

describe('the focus after the last page', () => {
  it('is on the first lesson that came', async () => {
    actions.olderLessonsAction.mockResolvedValue(older(null, 8, 7));
    await open(view('a', 9));
    await press(C.more);
    await waitFor(() => expect(document.activeElement).toBe(button('Restore Lesson 8')));
  });

  it('is on the list when other people restored all that was left', async () => {
    actions.olderLessonsAction.mockResolvedValue(older(null));
    await open(view('a', 9));
    await press(C.more);
    await waitFor(() => expect(document.activeElement).toBe(dialog().getByRole('list')));
    expect(names()).toBe('9');
  });
});

describe('a restore with older lessons on screen', () => {
  async function openAll() {
    actions.olderLessonsAction.mockResolvedValue(older('c', 7, 6));
    const shown = await open(view('a', 9, 8));
    await press(C.more);
    await waitFor(() => expect(names()).toBe('9,8,7,6'));
    return shown;
  }

  it('keeps them, each once, when the first page is read again', async () => {
    const { rerender } = await openAll();
    await press('Restore Lesson 9');
    await dialog().findByText(/is back/);
    rerender(removed(view('b', 8, 7)));
    expect(names()).toBe('8,7,6');
    await press(C.more);
    expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, 'c');
  });

  it('takes an older one off the list, which the first page does not have', async () => {
    const { rerender } = await openAll();
    await press('Restore Lesson 6');
    await dialog().findByText(/is back/);
    rerender(removed(view('a', 9, 8)));
    expect(names()).toBe('9,8,7');
  });

  it('shows the list as it is now when one was removed again meanwhile', async () => {
    const list = older('d', 7, 9);
    actions.restoreLessonAction.mockResolvedValue({ kind: 'removed_again', list });
    await openAll();
    await press('Restore Lesson 7');
    const said = await dialog().findByText(/restored and removed again/);
    expect(names()).toBe('7,9');
    expect(document.activeElement?.contains(said)).toBe(true);
    actions.olderLessonsAction.mockResolvedValue(older(null, 6));
    await press(C.more);
    expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, 'd');
  });

  it('takes one off the list that somebody else restored', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'gone' });
    await openAll();
    await press('Restore Lesson 7');
    expect((await dialog().findByRole('alert')).textContent).toContain('no longer here');
    expect(names()).toBe('9,8,6');
  });
});
