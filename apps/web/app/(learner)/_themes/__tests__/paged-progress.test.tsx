import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchCourses } from '../../_client/learner-api';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));

const course = (title: string) =>
  myCourse({
    enrolmentId: crypto.randomUUID(),
    course: { ...myCourse().course, id: crypto.randomUUID(), title },
  });

const active = () =>
  document.querySelector('[data-course][aria-current="true"]') ??
  screen.getByRole('region', { name: 'Active course' });

beforeEach(() => {
  resetNavigation('/courses');
  vi.mocked(fetchCourses).mockReset();
});
afterEach(cleanup);

it.each(THEMES)(
  'shows a picked course finishing on a later page in $name',
  async ({ Courses, id }) => {
    const first = { items: [course('Ladders')], nextCursor: 'more' };
    const picked = course('Toolbox');
    const next = { ...picked, course: { ...picked.course, title: 'Earlier title' } };
    const completed = {
      ...picked,
      state: 'completed' as const,
      countedAs: 'completed' as const,
      completedAt: '2026-12-08T14:00:00.000Z',
    };
    vi.mocked(fetchCourses).mockResolvedValueOnce({
      ok: true,
      data: { items: [completed, course('History')], nextCursor: null },
    });
    renderInTheme(
      <Courses first={first} asked={picked.course.id} askedCourse={picked} next={next} />,
    );
    expect(active().textContent).toContain('Toolbox');
    fireEvent.click(screen.getByRole('button', { name: 'Show more courses' }));
    await screen.findByText('History');
    expect(active().textContent).toContain('Ladders');
    const name = { atlas: 'Completed', paper: 'Done', studio: 'Finished' }[id];
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByText('Toolbox').closest('[data-course]')?.textContent).toContain(
      'Completed',
    );
    expect(screen.queryByText('Earlier title')).toBeNull();
  },
);
