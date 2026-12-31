import type { z } from 'zod';
import { LearnerProgress, ReportCourse } from './attempt.js';
import { pageOf } from './paging.js';

/** One course a person is or was enrolled in, and how far they are. */
export const PersonCourse = LearnerProgress.omit({
  userId: true,
  displayName: true,
  email: true,
  status: true,
  byHand: true,
  ownDueAt: true,
}).extend({
  course: ReportCourse.omit({ learners: true, completed: true }),
});
export type PersonCourse = z.infer<typeof PersonCourse>;

export const PersonCourseList = pageOf(PersonCourse);
export type PersonCourseList = z.infer<typeof PersonCourseList>;
