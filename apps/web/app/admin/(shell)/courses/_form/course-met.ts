import type { FormValues } from './course-form';
import { MEANWHILE_COPY } from './form-copy';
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
      ...(values.coverPhoto ? { coverVersion: met.course.coverVersion ?? null } : {}),
      unanswered: [],
    },
  };
}

/** What to show of a course found changed. Its picture and the like may be all that differs. */
export function shownOfMet(typed: FormValues, now: SeenForm, picturePending = false): TheirChanges {
  const shown = metCourse(typed, now) ?? { values: typed, clashes: [], hasOthers: false };
  if ((!typed.coverPhoto && !picturePending) || !now.course.coverVersion) {
    return shown;
  }
  const cover = { label: MEANWHILE_COPY.picture, theirs: 'an uploaded picture' };
  return { ...shown, clashes: [...shown.clashes, cover] };
}
