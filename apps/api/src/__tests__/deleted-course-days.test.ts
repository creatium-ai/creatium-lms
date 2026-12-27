import { DELETED_COURSE_DAYS as toldToPeople } from '@open-lms/contracts';
import { DELETED_COURSE_DAYS as kept } from '@open-lms/db';
import { expect, it } from 'vitest';

it('keeps a deleted course for as many days as people are told', () => {
  expect(kept).toBe(toldToPeople);
});
