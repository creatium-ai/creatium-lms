import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { markLessonAction, unmarkLessonAction } from '../../_actions/lesson-mark-actions';
import { readLessonHistory } from '../history-action';
import { LessonHistory } from '../LessonHistory';
import { toRow } from '../model';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
vi.mock('../history-action', () => ({ readLessonHistory: vi.fn() }));
vi.mock('../../_actions/lesson-mark-actions', () => ({
  markLessonAction: vi.fn(),
  unmarkLessonAction: vi.fn(),
}));

const LESSON = '44444444-4444-4444-8444-444444444401';
const WHO = { courseId: COURSE_ID, userId: LEARNER_ID, itemId: LESSON };
const at = '2026-11-02T08:00:00.000Z';
const mark = { id: 'mark-1', byName: 'Robin Vale', reason: 'Attended the class', markedAt: at };
const attempt = { startedAt: at, lastActivityAt: at, completedAt: null };
const lesson = { id: LESSON, title: 'Practice', attempt: null, mark: null };
type Lesson = Partial<{
  id: string;
  attempt: object;
  mark: object | null | undefined;
  earlier: true;
}>;

const read = vi.mocked(readLessonHistory);
const answers = (...given: Lesson[]) =>
  given.forEach((one) => read.mockResolvedValueOnce({ items: [{ ...lesson, ...one }] } as never));

async function show({ canMark = true, completedAt = null as string | null } = {}) {
  const row = toRow(aLearner({ completedAt, removedAt: null }));
  renderInTheme(<LessonHistory courseId={COURSE_ID} row={row} canMark={canMark} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show lesson history' }));
  await screen.findByText('Practice');
}
const MARK = 'Mark as complete: Practice';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('marking a lesson from its history', () => {
  it('needs a reason, and then says who marked it, when and why', async () => {
    answers({}, { mark });
    vi.mocked(markLessonAction).mockResolvedValue({ kind: 'done', completed: true });
    await show();
    press(MARK);
    press('Mark as complete');
    expect(screen.getByText('Say why, in one line.')).toBeTruthy();
    expect(markLessonAction).not.toHaveBeenCalled();
    const field = screen.getByLabelText<HTMLInputElement>('Reason');
    expect(field.placeholder).not.toBe('');
    fireEvent.change(field, { target: { value: ' Attended the class ' } });
    press('Mark as complete');
    expect(await screen.findByText(/^Marked complete by Robin Vale, .*2026/)).toBeTruthy();
    expect(markLessonAction).toHaveBeenCalledWith(WHO, 'Attended the class');
    expect(screen.getByText('Reason: Attended the class')).toBeTruthy();
    expect(screen.getByText('“Practice” is marked as complete.')).toBeTruthy();
    expect(screen.queryByText('Not started')).toBeNull();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('asks before an undo, and says that a completed course stays so', async () => {
    answers({ mark }, {});
    vi.mocked(unmarkLessonAction).mockResolvedValue({ kind: 'done', completed: false });
    await show({ completedAt: at });
    press('Undo: Practice');
    expect(screen.getByRole('alertdialog').textContent).toContain('stays complete.');
    expect(screen.getByRole('alertdialog').textContent).toContain('The course is already complete');
    expect(unmarkLessonAction).not.toHaveBeenCalled();
    press('Undo');
    expect(await screen.findByText('The completion of “Practice” is undone.')).toBeTruthy();
    expect(unmarkLessonAction).toHaveBeenCalledWith(WHO, 'mark-1');
    expect(await screen.findByRole('button', { name: MARK })).toBeTruthy();
  });

  it('leaves the course out of the question while it is not complete', async () => {
    answers({ mark });
    await show();
    press('Undo: Practice');
    expect(screen.getByRole('alertdialog').textContent).not.toContain('The course is already');
  });

  it('says why nothing was saved, and reads the lesson again', async () => {
    answers({}, { mark });
    vi.mocked(markLessonAction).mockResolvedValue({ kind: 'conflict' });
    await show();
    press(MARK);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'On site' } });
    press('Mark as complete');
    expect((await screen.findByRole('alert')).textContent).toContain('Nothing was saved');
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it.each([
    ['no answer came', async () => Promise.reject(new Error('offline'))],
    [
      'the server failed',
      async () => Promise.resolve({ kind: 'failed', requestId: null } as const),
    ],
    [
      'the lesson changed and still has no mark',
      async () => Promise.resolve({ kind: 'conflict' } as const),
    ],
  ])('keeps the reason they typed when %s', async (_why, answer) => {
    answers({}, {});
    vi.mocked(markLessonAction).mockImplementationOnce(answer);
    await show();
    press(MARK);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'On site' } });
    press('Mark as complete');
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect(screen.getByLabelText<HTMLInputElement>('Reason').value).toBe('On site');
    expect(router.refresh).not.toHaveBeenCalled();
    answers({ mark });
    vi.mocked(markLessonAction).mockResolvedValue({ kind: 'done', completed: true });
    press('Mark as complete');
    expect(await screen.findByText('“Practice” is marked as complete.')).toBeTruthy();
    expect(markLessonAction).toHaveBeenLastCalledWith(WHO, 'On site');
  });
});

describe('a lesson from before they renewed their certificate', () => {
  it.each([
    ['marked', { mark }],
    ['finished', { attempt: { ...attempt, completedAt: at } }],
  ])('can be marked again when it was %s, and not undone', async (_how, given) => {
    answers({ ...given, earlier: true });
    await show({ completedAt: at });
    expect(screen.getByText('This is from before they renewed their certificate.')).toBeTruthy();
    expect(screen.getByRole('button', { name: MARK })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
  });
});

describe('a lesson nobody can mark', () => {
  it.each([
    ['they finished it themselves', { attempt: { ...attempt, completedAt: at } }],
    ['it is the whole course, which has a mark of its own', { id: COURSE_ID }],
    ['the API is from before marks', { mark: undefined }],
  ])('has no button when %s', async (_why, given) => {
    answers(given);
    await show();
    expect(screen.queryByRole('button', { name: MARK })).toBeNull();
  });

  it('shows the mark without its button to someone who only reads', async () => {
    answers({ mark });
    await show({ canMark: false });
    expect(screen.getByText(/^Marked complete by Robin Vale/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
  });
});
