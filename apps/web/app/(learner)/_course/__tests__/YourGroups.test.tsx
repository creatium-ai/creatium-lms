import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Course as CourseData } from '../../_learning/model';
import { Course as Atlas } from '../../_themes/atlas/Course';
import { Course as Paper } from '../../_themes/paper/Course';
import { Course as Studio } from '../../_themes/studio/Course';
import { yourGroups } from '../YourGroups';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/courses/c1',
}));
afterEach(cleanup);

const course: CourseData = {
  id: 'c1',
  title: 'Listening',
  summary: null,
  due: null,
  finishedOn: null,
  certificateAt: null,
  modules: [{ id: 'm1', title: 'Start', opensAfter: null, items: [] }],
};

it('says the names of the groups alone', () => {
  expect(yourGroups(['Morning class'])).toBe('Your group: Morning class');
  expect(yourGroups(['Evening class', 'Morning class'])).toBe(
    'Your groups: Evening class, Morning class',
  );
  expect(yourGroups([])).toBeNull();
});

it.each([
  ['paper', Paper],
  ['studio', Studio],
  ['atlas', Atlas],
])('is one line on the course page of %s, and nothing without a group', (_look, Course) => {
  const shown = render(<Course course={{ ...course, groups: ['Morning class'] }} />);
  expect(shown.getAllByText('Your group: Morning class')).toHaveLength(1);
  shown.rerender(<Course course={course} />);
  expect(shown.queryByText(/^Your group/)).toBeNull();
});
