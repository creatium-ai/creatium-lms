import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID, newerCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { MyCourse } from '../../../_api/my-course';
import { launch, readCourse } from '../../_client/learner-api';
import { CourseView } from '../CourseView';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readCourse: vi.fn(),
  launch: vi.fn(),
}));

const NOT_HERE_YET = 'This course cannot be opened here yet';
const PATHS = { signInPath: null, signOutPath: null };
const show = (course: MyCourse) => renderInTheme(<CourseView course={course} paths={PATHS} />);

beforeEach(() => {
  resetNavigation(`/courses/${COURSE_ID}`);
  vi.mocked(readCourse).mockReset();
  vi.mocked(launch).mockReset();
});
afterEach(cleanup);

it('says so of a course of a type it does not know, keeps the enrolment and starts nothing', () => {
  show(newerCourse());
  expect(screen.getByRole('heading', { level: 1, name: 'Workplace podcasts' })).toBeTruthy();
  expect(screen.getByRole('heading', { level: 2, name: NOT_HERE_YET })).toBeTruthy();
  expect(screen.getByText(/You are still enrolled/)).toBeTruthy();
  expect(screen.queryAllByRole('button')).toEqual([]);
  expect(launch).not.toHaveBeenCalled();
});
