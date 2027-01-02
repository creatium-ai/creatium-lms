import { describe, expect, it } from 'vitest';
import { CoursePictureQuery, DeleteCoursePictureQuery, DeleteCourseQuery } from '../course.js';

describe.each([
  ['a deletion', DeleteCourseQuery],
  ['a picture', CoursePictureQuery],
  ['a picture removal', DeleteCoursePictureQuery],
])('what %s says of the course it saw', (_of, Query) => {
  it.each([
    [{}, {}],
    [{ wasPublished: 'false' }, { wasPublished: false }],
    [{ wasPublished: 'true' }, { wasPublished: true }],
  ])('reads %j', (query, read) => {
    expect(Query.parse(query)).toEqual(read);
  });

  it.each([{ wasPublished: 'no' }, { wasPublished: '' }, { published: 'true' }])(
    'refuses %j',
    (query) => {
      expect(Query.safeParse(query).success).toBe(false);
    },
  );
});

it('only accepts the seen picture version on removal and normalizes its case', () => {
  const coverVersion = 'ABCD1234-5678-4567-8901-ABCDEFFEDCBA';
  expect(DeleteCoursePictureQuery.parse({ coverVersion })).toEqual({
    coverVersion: coverVersion.toLowerCase(),
  });
  expect(CoursePictureQuery.safeParse({ coverVersion }).success).toBe(false);
  for (const value of ['', 'bad', null, [coverVersion, coverVersion]]) {
    expect(DeleteCoursePictureQuery.safeParse({ coverVersion: value }).success).toBe(false);
  }
});
