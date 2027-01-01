import { expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/courses';
import { callApi } from '../call';
import { enrollInCourse, fetchCatalog } from '../course-catalog';

vi.mock('../call', () => ({ callApi: vi.fn() }));

it('lists and joins as the signed-in person without sending a user id', async () => {
  await fetchCatalog('next');
  await enrollInCourse(COURSE_ID);
  const [read, join] = vi.mocked(callApi).mock.calls;
  expect(read?.[0]).toEqual({
    method: 'GET',
    path: '/me/catalog',
    query: { cursor: 'next' },
    shape: expect.anything(),
  });
  expect(join?.[0]).toEqual({
    method: 'PUT',
    path: `/me/catalog/${COURSE_ID}`,
    shape: expect.anything(),
  });
});
