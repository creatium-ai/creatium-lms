import { describe, expect, it } from 'vitest';
import { DeleteCourseQuery } from '../course.js';

describe('what a deletion says of the course it saw', () => {
  it.each([
    [{}, {}],
    [{ wasPublished: 'false' }, { wasPublished: false }],
    [{ wasPublished: 'true' }, { wasPublished: true }],
  ])('reads %j', (query, read) => {
    expect(DeleteCourseQuery.parse(query)).toEqual(read);
  });

  it.each([{ wasPublished: 'no' }, { wasPublished: '' }, { published: 'true' }])(
    'refuses %j',
    (query) => {
      expect(DeleteCourseQuery.safeParse(query).success).toBe(false);
    },
  );
});
