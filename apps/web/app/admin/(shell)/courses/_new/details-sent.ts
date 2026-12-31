import { withPhoto } from '../_cover/picture';
import { changeOfMet } from '../_form/course-met';
import type { SeenForm } from '../_form/seen-form';
import type { CourseToSave } from './save-course';

/** The course has its name and description here. What it opens is in its modules. */
const RULES = { contentOptional: true, contentFixed: true } as const;

/** What the page now takes as shown of a met course: what it has just saved. */
export function keepSeen(
  course: CourseToSave,
  met: SeenForm,
  updatedAt = met.course.updatedAt,
): void {
  const chosePhoto = course.values.coverPhoto !== met.initial.coverPhoto && !course.picturePending;
  const coverVersion = chosePhoto && course.values.coverPhoto ? null : met.course.coverVersion;
  const seen = { ...met.course, updatedAt, coverVersion };
  course.met.current = { ...met, course: seen, initial: course.values };
}

/** What is sent of the details: only what was typed, for a course that somebody else changed. */
export function detailsOf({ values, picturePending }: CourseToSave, met: SeenForm | null) {
  const keepsCover = picturePending || values.coverPhoto === met?.initial.coverPhoto;
  const typed = keepsCover ? { ...values, coverPhoto: '' } : values;
  return met
    ? { ...changeOfMet(typed, met), rules: RULES }
    : { values: picturePending ? typed : withPhoto(typed, typed.title), rules: RULES };
}
