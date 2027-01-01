import { MyCourseGrades } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { fetchMyGrades } from '../../../_api/course-grades';
import { loadMyGrades } from '../load';

vi.mock('../../../_api/course-grades', () => ({ fetchMyGrades: vi.fn() }));

const course = '00000000-0000-4000-8000-000000000001';
const lessonId = '00000000-0000-4000-8000-000000000002';
const lessons = [{ id: lessonId, title: 'Outside tool', weight: 1 }];

async function read(grades: MyCourseGrades) {
  vi.mocked(fetchMyGrades).mockResolvedValueOnce({ ok: true, data: MyCourseGrades.parse(grades) });
  return loadMyGrades(course);
}

afterEach(cleanup);

it.each([
  [0, '0%'],
  [17, '85%'],
] as const)(
  'replaces a pending grade with %i points out of 20 until sharing stops',
  async (raw, label) => {
    const pending = await read({
      enabled: true,
      lessons,
      scores: [],
      markedComplete: [],
      grade: { status: 'pending', missing: [lessonId], soFar: null },
    });
    const { rerender } = renderInTheme(pending);
    expect(screen.getAllByText('No score yet')).toHaveLength(2);

    const scaled = raw / 20;
    rerender(
      await read({
        enabled: true,
        lessons,
        scores: [{ lessonId, raw, scaled, verdict: null, final: true }],
        markedComplete: [],
        grade: { status: 'graded', score: scaled },
      }),
    );
    const region = screen.getByRole('region', { name: 'Grades' });
    expect(region.textContent).toContain(`Course grade: ${label}`);
    const lesson = within(region).getByRole('listitem');
    expect(within(lesson).getByText(label)).toBeTruthy();
    expect(screen.queryByText('No score yet')).toBeNull();

    rerender(await read({ enabled: false }));
    expect(screen.queryByRole('region', { name: 'Grades' })).toBeNull();
  },
);
