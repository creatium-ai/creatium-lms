import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { readLessonHistory } from '../history-action';
import { LearnerDialog } from '../LearnerDialog';
import { toRow } from '../model';

vi.mock('../history-action', () => ({ readLessonHistory: vi.fn() }));
const read = vi.mocked(readLessonHistory);
const dialog = (row = toRow(aLearner())) => (
  <LearnerDialog courseId={COURSE_ID} row={row} onClose={vi.fn()} />
);
const show = () => {
  renderInTheme(dialog());
  return screen.getByRole('button', { name: 'Show lesson history' });
};
const attempt = {
  startedAt: '2026-11-02T08:00:00.000Z',
  lastActivityAt: '2026-11-04T09:00:00.000Z',
  completedAt: '2026-11-03T08:00:00.000Z',
};
const items = [
  { id: '1', title: 'Overview', attempt },
  { id: '2', title: 'Practice', attempt: { ...attempt, completedAt: null } },
  { id: '3', title: 'Review', attempt: null },
];

afterEach(() => {
  cleanup();
  read.mockReset();
});

describe('lesson history', () => {
  it('reads one learner on demand and only shows recorded dates', async () => {
    read.mockResolvedValue({ items });
    const button = show();
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(read).toHaveBeenCalledWith({ courseId: COURSE_ID, userId: LEARNER_ID });
    await screen.findByText('Not started');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const dates = (name: string) => {
      const title = screen.getByRole('heading', { name });
      return Array.from(title.parentElement!.querySelectorAll('time'), (time) => time.dateTime);
    };
    expect(dates('Overview')).toEqual([
      attempt.startedAt,
      attempt.lastActivityAt,
      attempt.completedAt,
    ]);
    expect(dates('Practice')).toEqual([attempt.startedAt, attempt.lastActivityAt]);
    expect(dates('Review')).toEqual([]);
    expect(screen.getAllByText('Last visited')).toHaveLength(2);
    expect(screen.getAllByText('Finished')).toHaveLength(1);
    fireEvent.click(button);
    expect(screen.queryByText('Overview')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('refreshes open history with the report row and keeps closed history idle', async () => {
    read.mockResolvedValueOnce({ items }).mockResolvedValueOnce({ items: [] });
    const row = toRow(aLearner());
    const { rerender } = renderInTheme(dialog(row));
    fireEvent.click(screen.getByRole('button', { name: 'Show lesson history' }));
    await screen.findByText('Overview');
    rerender(dialog(row));
    expect(read).toHaveBeenCalledTimes(1);
    rerender(dialog({ ...row, lastActiveAt: attempt.lastActivityAt }));
    expect(screen.queryByText('Overview')).toBeNull();
    await screen.findByText('No lessons in this course.');
    expect(read).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Hide lesson history' }));
    rerender(dialog({ ...row, completedAt: attempt.completedAt }));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('ignores a late response for an earlier row of that learner', async () => {
    const old = Promise.withResolvers<{ items: typeof items }>();
    read.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ items: [] });
    const { rerender } = renderInTheme(dialog());
    fireEvent.click(screen.getByRole('button', { name: 'Show lesson history' }));
    rerender(dialog({ ...toRow(aLearner()), lastActiveAt: attempt.lastActivityAt }));
    await screen.findByText('No lessons in this course.');
    await act(async () => old.resolve({ items }));
    expect(screen.getByText('No lessons in this course.')).toBeTruthy();
    expect(screen.queryByText('Overview')).toBeNull();
  });

  it('allows retry after a failed request and distinguishes an empty course', async () => {
    read.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce({ items: [] });
    const button = show();
    fireEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load');
    fireEvent.click(button);
    expect(await screen.findByText('No lessons in this course.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
