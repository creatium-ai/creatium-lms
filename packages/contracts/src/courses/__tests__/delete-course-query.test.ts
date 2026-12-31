import { describe, expect, it } from 'vitest';
import { CoursePictureQuery, DeleteCourseQuery } from '../course.js';

describe.each([
  ['a deletion', DeleteCourseQuery],
  ['a picture', CoursePictureQuery],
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
