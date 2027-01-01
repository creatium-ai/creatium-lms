import type { MyCourseGrades } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { fetchMyGrades } from '../../../_api/course-grades';
import { loadMyGrades } from '../load';

vi.mock('../../../_api/course-grades', () => ({ fetchMyGrades: vi.fn() }));

const [quiz, exam, extra] = ['quiz', 'exam', 'extra'];
const grades: MyCourseGrades = {
  enabled: true,
  lessons: [
    { id: quiz, title: 'Quiz', weight: 1 },
    { id: exam, title: 'Exam', weight: 3 },
    { id: extra, title: 'Extra', weight: 0 },
  ],
  markedComplete: [],
  scores: [{ lessonId: quiz, scaled: 0.8, raw: null, verdict: 'passed', final: true }],
  grade: { status: 'pending', missing: [exam], soFar: 0.8 },
};
type Answer = Awaited<ReturnType<typeof fetchMyGrades>>;

async function show(answer: object) {
  vi.mocked(fetchMyGrades).mockResolvedValue(answer as Answer);
  return renderInTheme(await loadMyGrades('course'));
}
afterEach(cleanup);

describe('the grades of a learner', () => {
  it('say what counts how much, each own score, and the grade so far', async () => {
    await show({ ok: true, data: grades });
    const part = screen.getByRole('region', { name: 'Grades' });
    expect(part.textContent).toContain('Course grade: 80% so far');
    expect(screen.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'QuizCounts 25%80%, passed',
      'ExamCounts 75%No score yet',
      'ExtraDoes not countNo score yet',
    ]);
  });

  it('say which lesson was marked complete, and nothing of who did so or why', async () => {
    const marked = { ...grades, markedComplete: [exam], grade: { status: 'graded', score: 0.8 } };
    await show({ ok: true, data: marked });
    const part = screen.getByRole('region', { name: 'Grades' });
    expect(part.textContent).toContain('Course grade: 80%Quiz');
    expect(screen.getAllByRole('listitem')[1]?.textContent).toBe('ExamCounts 75%Marked complete');
  });

  it('say that no grade will come when every lesson was only marked', async () => {
    const all = { scores: [], markedComplete: [quiz, exam], grade: { status: 'marked' } };
    await show({ ok: true, data: { ...grades, ...all } });
    expect(screen.getByText('No grade, marked complete')).toBeTruthy();
  });

  it.each([
    ['grades are off', { ok: true, data: { enabled: false } }],
    ['they could not be read', { ok: false, failure: { code: 'internal' } }],
    ['no lesson brings a score', { ok: true, data: { ...grades, lessons: [] } }],
  ])('are not there when %s', async (_why, answer) => {
    await show(answer);
    expect(screen.queryByText('Grades')).toBeNull();
  });
});
