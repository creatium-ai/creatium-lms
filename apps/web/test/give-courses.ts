import type { GiveCoursesCheckResponse } from '@open-lms/contracts';

/** What the check of a choice says. */
export const giveCounts = (
  change: Partial<GiveCoursesCheckResponse> = {},
): GiveCoursesCheckResponse => ({
  ...{ people: 2, courses: 2, new: 3, returns: 0, existing: 1, haveIt: [], isDraft: false },
  ...{ peopleLeftOut: [], coursesLeftOut: [], courseEmails: false, seen: 'a'.repeat(64) },
  ...change,
});
export const giveCounted = (change?: Partial<GiveCoursesCheckResponse>) => ({
  kind: 'counted',
  counts: giveCounts(change),
});
