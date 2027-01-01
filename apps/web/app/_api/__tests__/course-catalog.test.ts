import { expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/courses';
import { callApi } from '../call';
import { enrollInCourse, fetchCatalog, joinCourseByCode, takeBackRequest } from '../course-catalog';

vi.mock('../call', () => ({ callApi: vi.fn() }));

it('lists and joins as the signed-in person without sending a user id', async () => {
  await fetchCatalog('next');
  await enrollInCourse(COURSE_ID);
  await takeBackRequest(COURSE_ID);
  const [read, join, back] = vi.mocked(callApi).mock.calls;
  expect(read?.[0]).toEqual({
    method: 'GET',
    path: '/me/catalog',
    query: { cursor: 'next', codes: 'true' },
    shape: expect.anything(),
  });
  expect(join?.[0]).toEqual({
    method: 'PUT',
    path: `/me/catalog/${COURSE_ID}`,
    shape: expect.anything(),
  });
  expect(back?.[0]).toMatchObject({ method: 'DELETE', path: `/me/catalog/${COURSE_ID}` });
});

it('sends a code in the body, never in the address', async () => {
  vi.mocked(callApi).mockClear();
  const body = { code: 'ABCD 2345', courseId: COURSE_ID };
  await joinCourseByCode(body);
  expect(callApi).toHaveBeenCalledWith({
    method: 'POST',
    path: '/me/catalog/code',
    body,
    shape: expect.anything(),
  });
});
