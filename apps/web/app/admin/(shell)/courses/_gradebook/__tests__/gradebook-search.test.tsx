import type { GradebookRow } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { fetchGradebook } from '../../../../../_api/course-grades';
import { GradebookScreen } from '../GradebookScreen';
import { loadGradebook } from '../load';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_api/course-grades', () => ({ fetchGradebook: vi.fn() }));

const lessonId = crypto.randomUUID();
const result = (scaled: number): Pick<GradebookRow, 'grade' | 'scores'> => ({
  grade: { status: 'graded', score: scaled },
  scores: [{ lessonId, scaled, raw: null, verdict: null, final: true }],
});
const person = (name: string, scaled: number): GradebookRow => ({
  userId: crypto.randomUUID(),
  enrolmentId: crypto.randomUUID(),
  displayName: name,
  email: null,
  markedComplete: [],
  ...result(scaled),
});

async function show(items: GradebookRow[], q: string | null = null) {
  vi.mocked(fetchGradebook).mockResolvedValueOnce({
    ok: true,
    data: {
      course: { id: COURSE_ID, title: 'Workshop' },
      enabled: true,
      lessons: [{ id: lessonId, title: 'Quiz', weight: 1 }],
      items,
      nextCursor: null,
    },
  });
  const view = await loadGradebook(COURSE_ID, { q, after: null });
  const may = { everyone: true, mayCorrect: false };
  return <GradebookScreen courseId={COURSE_ID} view={view} refusedSearch={false} {...may} />;
}

afterEach(cleanup);

it('updates an open grade sheet but does not reopen it when a filtered person returns', async () => {
  const ada = person('Ada', 0.8);
  const lee = person('Lee', 0.6);
  const { rerender } = renderInTheme(await show([ada, lee]));
  const list = screen.getByRole('list', { name: 'Scores by person and lesson', hidden: true });
  fireEvent.click(within(list).getByRole('button', { name: /Ada/, hidden: true }));
  const sheet = await screen.findByRole('dialog', { name: 'Scores of Ada' });
  expect(sheet.textContent).toContain('80%');

  const corrected = { ...ada, ...result(0.9) };
  rerender(await show([corrected, lee]));
  expect(screen.getByRole('dialog')).toBe(sheet);
  expect(sheet.textContent).toContain('90%');

  rerender(await show([lee], 'Lee'));
  expect(screen.queryByRole('dialog')).toBeNull();
  screen.getByPlaceholderText('Search people').focus();
  rerender(await show([corrected, lee]));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByPlaceholderText('Search people'));
});
