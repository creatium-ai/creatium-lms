import { describe, expect, it } from 'vitest';
import { reviewedTarget } from '../target';

const courseId = 'cda4de2c-58ac-4e7f-9182-a68776961412';
const moduleId = '04fdfd4f-55ed-4a5c-9eab-84543bbadb1a';
const reviewed = { courseId, moduleId, revision: 7, wasPublished: true };

describe('reviewed package target', () => {
  it('keeps the reviewed revision and publication state of a stored module', () => {
    expect(reviewedTarget({ ...reviewed, stored: true })).toEqual(reviewed);
  });

  it.each([{ moduleId: null }, { stored: false }, { revision: null }, { wasPublished: null }])(
    'refuses an unfinished target (%s)',
    (change) => {
      expect(reviewedTarget({ ...reviewed, stored: true, ...change })).toBeNull();
    },
  );
});
