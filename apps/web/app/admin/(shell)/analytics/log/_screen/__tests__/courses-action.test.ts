// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { aReportCourse } from '../../../../../../../test/progress';
import { fetchReportCourses } from '../../../../../../_api/courses';
import { findReportCourses } from '../courses-action';

vi.mock('../../../../../../_api/courses', () => ({ fetchReportCourses: vi.fn() }));
vi.mock('../../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

it('finds the courses the person may report on, a page at a time', async () => {
  const course = aReportCourse();
  const data = { items: [course], nextCursor: 'more' };
  vi.mocked(fetchReportCourses).mockResolvedValue({ ok: true, data });
  expect(await findReportCourses('price', null)).toEqual({
    kind: 'found',
    items: [{ id: course.id, title: course.title }],
    next: 'more',
  });
  expect(fetchReportCourses).toHaveBeenCalledWith('search=price&limit=20');
});

it('asks nothing for what cannot be a search or a place', async () => {
  expect(await findReportCourses({}, null)).toMatchObject({ kind: 'found', items: [] });
  expect(await findReportCourses('', 7)).toEqual({ kind: 'failed' });
  expect(fetchReportCourses).not.toHaveBeenCalled();
});
