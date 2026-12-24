import { describe, expect, it } from 'vitest';
import { COVER_PHOTOS } from '../cover.js';
import { CreateCourseBody, UpdateCourseBody } from '../course.js';

const ADDRESS = 'https://images.example.test/safety.webp';

describe('the photo chosen for a course', () => {
  it.each(COVER_PHOTOS)('can be %s', (coverPhoto) => {
    expect(CreateCourseBody.parse({ title: 'T', coverPhoto }).coverPhoto).toBe(coverPhoto);
    expect(UpdateCourseBody.parse({ coverPhoto })).toEqual({ coverPhoto });
  });

  it('can be taken away', () => {
    expect(UpdateCourseBody.parse({ coverPhoto: null })).toEqual({ coverPhoto: null });
  });

  it.each(['unknown-photo', '', 2, '../desk-forest'])('cannot be %j', (coverPhoto) => {
    expect(CreateCourseBody.safeParse({ title: 'T', coverPhoto }).success).toBe(false);
    expect(UpdateCourseBody.safeParse({ coverPhoto }).success).toBe(false);
  });

  it('does not go with an address, unless one of them is taken away', () => {
    const both = { thumbnailUrl: ADDRESS, coverPhoto: COVER_PHOTOS[0] };
    expect(CreateCourseBody.safeParse({ title: 'T', ...both }).success).toBe(false);
    expect(UpdateCourseBody.safeParse(both).success).toBe(false);
    expect(UpdateCourseBody.safeParse({ ...both, thumbnailUrl: null }).success).toBe(true);
  });
});
