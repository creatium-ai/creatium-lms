import type { Course } from '../../../../_api/course-shape';
import { rulesOf, valuesOf, type FormRules, type FormValues } from './course-form';
import type { SavedCourse } from './useSavedCover';

/** Of the saves that got no answer, the newest are enough to look for. */
export const MOST_UNANSWERED = 9;

/** A course as its form shows it: what a change to it is made from. */
export interface SeenForm {
  course: SavedCourse;
  rules: FormRules;
  initial: FormValues;
}

export const seenFormOf = (course: Course): SeenForm => ({
  course: {
    id: course.id,
    updatedAt: course.updatedAt,
    title: course.title,
    thumbnailUrl: course.thumbnailUrl,
    coverPhoto: course.coverPhoto,
    coverVersion: course.coverVersion,
  },
  rules: rulesOf(course),
  initial: valuesOf(course),
});
