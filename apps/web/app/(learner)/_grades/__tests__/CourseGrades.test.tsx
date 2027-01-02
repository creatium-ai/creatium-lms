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

  it('say that a trainer changed a score', async () => {
    const [score] = grades.enabled ? grades.scores : [];
    const scores = [{ ...score, scaled: 0.85, verdict: null, corrected: true }];
    await show({ ok: true, data: { ...grades, scores } });
    expect(screen.getAllByRole('listitem')[0]?.textContent).toBe(
      'QuizCounts 25%. Changed by your trainer85%',
    );
  });

  it.each([
    ['grades are off', { ok: true, data: { enabled: false } }],
    ['they could not be read', { ok: false, failure: { code: 'internal' } }],
    ['no lesson brings a score', { ok: true, data: { ...grades, lessons: [] } }],
  ])('are not there when %s', async (_why, answer) => {
    await show(answer);
    expect(screen.queryByText('Grades')).toBeNull();
  });

  it('stand under their categories, with a level once the grade is final', async () => {
    const rules = {
      ...grades,
      lessons: [
        { id: quiz, title: 'Quiz', weight: 1, categoryId: 'practice' },
        { id: exam, title: 'Exam', weight: 1, categoryId: 'final' },
      ],
      categories: [
        { id: 'final', name: 'Final test', weight: 3 },
        { id: 'practice', name: 'Practice', weight: 1 },
      ],
      levels: [
        { name: 'Developing', from: 0 },
        { name: 'Proficient', from: 85 },
      ],
      grade: {
        status: 'graded',
        score: 0.9,
        categories: [
          { id: 'final', score: 0.93, final: true },
          { id: 'practice', score: 0.8, final: true },
        ],
      },
    };
    await show({ ok: true, data: rules });
    expect(screen.getByText('90%, Proficient')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'Final testCounts 75%93%',
      'ExamCounts 75%No score yet',
      'PracticeCounts 25%80%',
      'QuizCounts 25%80%, passed',
    ]);
  });

  it.each([
    ['what has no score yet', {}, 'You need 70% to pass. Still to be scored: Exam.'],
    [
      'that the grade is too low',
      { grade: { status: 'graded', score: 0.69 } },
      'You need 70% to pass. Your grade is below that. A better score in a lesson can raise it.',
    ],
    [
      'that other lessons are left',
      { grade: { status: 'graded', score: 0.7 } },
      'You need 70% to pass. You have it. Finish the lessons that are left to complete the course.',
    ],
    [
      'that only new scores count for a new certificate',
      { renewing: true, grade: { status: 'graded', score: 0.9 } },
      'You need 70% to pass. For your new certificate, only scores from this time count.',
    ],
    ['no more once the course is completed', { completed: true }, 'You need 70% to pass.'],
  ])('say what it takes to pass, and %s', async (_what, changes, text) => {
    await show({ ok: true, data: { ...grades, passPercent: 70, completed: false, ...changes } });
    expect(screen.getByText(text)).toBeTruthy();
  });
});
