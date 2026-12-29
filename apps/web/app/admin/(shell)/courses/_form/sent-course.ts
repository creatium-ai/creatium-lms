import type { CoverPhoto } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { defaultPhotoOf } from '../_cover/picture';
import { CONTENT_FIELDS, type FormValues } from './course-form';
import { metCourse } from './met-course';
import { seenFormOf } from './seen-form';

/**
 * The photo a new course starts with, also when nobody chose one: stored, so that a new name does
 * not change its picture later.
 */
export const photoFor = ({
  coverPhoto,
  title,
}: Pick<FormValues, 'title'> & { coverPhoto: CoverPhoto | '' }): CoverPhoto | undefined =>
  coverPhoto || defaultPhotoOf(title)?.name;

/** What a course of lessons opens is in them, so a form without an address says nothing of it. */
function withoutLessons(values: FormValues, course: Course, theirs: FormValues): FormValues {
  if (course.moduleCounts === undefined || values.url.trim() !== '') {
    return values;
  }
  return { ...values, ...Object.fromEntries(CONTENT_FIELDS.map((name) => [name, theirs[name]])) };
}

/** `photo`: the one it should have, where that is to be compared. */
function matches(values: FormValues, course: Course, photo: string | undefined): boolean {
  const now = seenFormOf(course);
  const typed = withoutLessons(values, course, now.initial);
  const isOrder = (typed.inOrder ?? false) === (now.initial.inOrder ?? false);
  const hasOwnPicture = !values.coverPhoto && Boolean(course.coverVersion);
  const isPicture = !photo || hasOwnPicture || photo === course.coverPhoto;
  return isOrder && isPicture && metCourse(typed, now) === null;
}

/** Whether the course has what the form says. A photo nobody chose is not compared. */
export const isAsForm = (values: FormValues, course: Course): boolean =>
  matches(values, course, values.coverPhoto || undefined);

/** Whether the course is as a try that sent this form made it, or left it. */
export const isAsSent = (said: FormValues, course: Course): boolean =>
  matches(said, course, photoFor(said as Parameters<typeof photoFor>[0]));
