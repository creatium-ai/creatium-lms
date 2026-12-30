import { describe, expect, it } from 'vitest';
import { CompleteVideoUploadQuery } from '../video.js';

describe('what completing a video says of the course it saw', () => {
  it.each([
    [{}, {}],
    [{ wasPublished: 'false' }, { wasPublished: false }],
    [{ wasPublished: 'true' }, { wasPublished: true }],
  ])('reads %j', (query, read) => {
    expect(CompleteVideoUploadQuery.parse(query)).toEqual(read);
  });

  it.each([{ wasPublished: 'no' }, { wasPublished: '' }, { published: 'true' }])(
    'refuses %j',
    (query) => {
      expect(CompleteVideoUploadQuery.safeParse(query).success).toBe(false);
    },
  );
});
