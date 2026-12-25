import { describe, expect, it } from 'vitest';
import { ActiveCourseBody } from '../active-course.js';
import { MyCourseList } from '../attempt.js';

const COURSE = '1a1a1a1a-0000-4000-8000-000000000001';

describe('the active course in the list of my courses', () => {
  it('reads the list of an API that does not keep the choice', () => {
    const older = { items: [], nextCursor: null };
    expect(MyCourseList.parse(older)).toEqual(older);
  });

  it.each([COURSE, null])('says which one was picked: %s', (activeCourseId) => {
    const list = { items: [], nextCursor: null, activeCourseId };
    expect(MyCourseList.parse(list)).toEqual(list);
  });
});

describe('picking the active course', () => {
  it('names one course', () => {
    expect(ActiveCourseBody.parse({ courseId: COURSE })).toEqual({ courseId: COURSE });
  });

  it.each([{}, { courseId: 'none' }, { courseId: COURSE, userId: COURSE }])(
    'refuses %j',
    (body) => {
      expect(ActiveCourseBody.safeParse(body).success).toBe(false);
    },
  );
});
