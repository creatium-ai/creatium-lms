import type { Gradebook, GradebookRow } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../../test/me';
import { renderInTheme } from '../../../../../../../test/render';
import { fetchGradebook } from '../../../../../../_api/course-grades';
import { loadMe, type Me } from '../../../../../../_api/me';
import page from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));
vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/course-grades', () => ({
  fetchGradebook: vi.fn(),
  fetchLessonGrade: vi.fn(),
  correctLessonGrade: vi.fn(),
}));

const [quiz, exam] = ['quiz', 'exam'];
const score = { lessonId: quiz, scaled: 0.8, raw: null, verdict: 'passed', final: true } as const;
const ada: GradebookRow = {
  enrolmentId: 'e1',
  userId: 'u1',
  displayName: 'Ada',
  email: null,
  scores: [score],
  markedComplete: [],
  grade: { status: 'pending', missing: [exam], soFar: 0.8 },
};
const book = (changes: Partial<Gradebook> = {}): Gradebook => ({
  course: { id: COURSE_ID, title: 'Fire safety' },
  enabled: true,
  lessons: [
    { id: quiz, title: 'Quiz', weight: 1 },
    { id: exam, title: 'Exam', weight: 1 },
  ],
  items: [
    ada,
    {
      enrolmentId: 'e2',
      userId: 'u2',
      displayName: null,
      email: 'bo@example.test',
      scores: [],
      markedComplete: [],
      grade: { status: 'pending', missing: [quiz, exam], soFar: null },
    },
  ],
  nextCursor: null,
  ...changes,
});
type Answer = Awaited<ReturnType<typeof fetchGradebook>>;
const answer = (data: Gradebook) =>
  vi.mocked(fetchGradebook).mockResolvedValue({ ok: true, data } as Answer);

async function open(me: Me = personWith('manager'), query: Record<string, string> = {}) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  renderInTheme(
    await page({
      params: Promise.resolve({ id: COURSE_ID }),
      searchParams: Promise.resolve(query),
    }),
  );
}
const cells = () =>
  within(screen.getByRole('table', { name: 'Scores by person and lesson' }))
    .getAllByRole('row')
    .map((row) => Array.from(row.querySelectorAll('th,td'), (cell) => cell.textContent));

beforeEach(() => {
  vi.mocked(fetchGradebook).mockReset();
  answer(book());
});
afterEach(cleanup);

describe('the gradebook page', () => {
  it('has people as rows, lessons as columns and the grade at the end', async () => {
    await open();
    expect(cells()).toEqual([
      ['Name', 'Quiz', 'Exam', 'Course grade'],
      ['Ada', '80% Passed', 'No score yet', '80% so far'],
      ['bo@example.test', 'No score yet', 'No score yet', 'No score yet'],
    ]);
  });

  it('opens one person with every lesson, as a phone lists them', async () => {
    await open();
    const list = screen.getByRole('list', {
      name: 'Scores by person and lesson',
      hidden: true,
    });
    fireEvent.click(within(list).getByRole('button', { name: /Ada/, hidden: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Scores of Ada' });
    expect(dialog.textContent).toContain('Quiz80%, passed');
    expect(dialog.textContent).toContain('ExamNo score yet');
  });

  it('says which lesson was marked complete, beside a score that is not final', async () => {
    const [, bo] = book().items;
    const open40 = { ...score, lessonId: exam, scaled: 0.4, verdict: null, final: false } as const;
    answer(
      book({
        items: [
          { ...ada, scores: [score, open40], markedComplete: [exam] },
          { ...bo!, markedComplete: [quiz, exam], grade: { status: 'marked' } },
        ],
      }),
    );
    await open();
    expect(cells().slice(1)).toEqual([
      ['Ada', '80% Passed', '40% so farMarked complete', '80% so far'],
      ['bo@example.test', 'Marked complete', 'Marked complete', 'No grade, marked complete'],
    ]);
    const list = screen.getByRole('list', { name: 'Scores by person and lesson', hidden: true });
    const row = within(list).getByRole('button', { name: /bo@/, hidden: true });
    expect(row.textContent).toContain('No grade, marked complete');
    expect(row.textContent).not.toContain('Course grade');
  });

  it('opens one person from the table too, and marks a score that a trainer set', async () => {
    answer(book({ items: [{ ...ada, scores: [{ ...score, verdict: null, corrected: true }] }] }));
    await open();
    expect(cells()[1]?.[1]).toBe('80% Corrected');
    const table = screen.getByRole('table', { name: 'Scores by person and lesson' });
    fireEvent.click(within(table).getByRole('button', { name: 'Ada' }));
    expect(await screen.findByRole('dialog', { name: 'Scores of Ada' })).toBeTruthy();
  });

  it('has the grade in each category before the course grade, and its level', async () => {
    const totals = [{ id: 'practice', score: 0.8, final: false }];
    const levels = [{ name: 'Developing', from: 0 }];
    answer(
      book({
        categories: [{ id: 'practice', name: 'Practice', weight: 1 }],
        levels,
        items: [{ ...ada, grade: { status: 'graded', score: 0.8, categories: totals } }],
      }),
    );
    await open();
    expect(cells()).toEqual([
      ['Name', 'Quiz', 'Exam', 'Practice', 'Course grade'],
      ['Ada', '80% Passed', 'No score yet', '80% so far', '80%, Developing'],
    ]);
  });

  it('has no grade column while the course gives none, and says so', async () => {
    answer(book({ enabled: false }));
    await open();
    expect(cells()[0]).toEqual(['Name', 'Quiz', 'Exam']);
    expect(screen.getByText(/gives no course grade/)).toBeTruthy();
  });

  it('asks for the search and the page of the address', async () => {
    await open(managerOfATeam(), { q: 'ada', after: 'abc' });
    const query = new URLSearchParams(vi.mocked(fetchGradebook).mock.lastCall?.[1]);
    expect(Object.fromEntries(query)).toEqual({ limit: '25', search: 'ada', cursor: 'abc' });
    expect(screen.getByText(/The people of your teams/)).toBeTruthy();
  });

  it('says that no lesson brings a score, that nobody matches, and that the course is gone', async () => {
    answer(book({ lessons: [], items: [] }));
    await open();
    expect(screen.getByText('No scores to show')).toBeTruthy();
    cleanup();
    answer(book({ items: [] }));
    await open(personWith('manager'), { q: 'zed' });
    expect(screen.getByText('No people match that search')).toBeTruthy();
    cleanup();
    vi.mocked(fetchGradebook).mockResolvedValue({ ok: false, kind: 'not_found' } as Answer);
    await open();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
