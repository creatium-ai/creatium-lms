import type { FormValues } from './course-form';
import { metCourse } from './met-course';
import type { SeenForm } from './seen-form';
import type { TheirChanges } from './their-changes';

/** What a change of the course that was met starts from: what it has, as it was last seen. */
export function changeOfMet(values: FormValues, met: SeenForm) {
  return {
    values,
    shownCategory: met.initial.category,
    opened: {
      values: met.initial,
      videoId: met.file?.videoId ?? null,
      updatedAt: met.course.updatedAt,
      coverVersion: met.course.coverVersion,
      unanswered: [],
    },
  };
}

/** What to show of a course found changed. Its picture and the like may be all that differs. */
export const shownOfMet = (typed: FormValues, now: SeenForm): TheirChanges =>
  metCourse(typed, now) ?? { values: typed, clashes: [], hasOthers: false };
