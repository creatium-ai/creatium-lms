import type { CourseCover } from '@open-lms/contracts';
import { pictureOf } from '../../admin/(shell)/courses/_cover/picture';

/**
 * The address of a course's picture: the one the admin area shows. Only an uploaded one comes from
 * another address, which a learner may ask for.
 */
export const coverOf = (course: CourseCover & { id: string; title: string }): string =>
  course.coverVersion === null
    ? pictureOf({ title: course.title, coverPhoto: course.coverPhoto, thumbnailUrl: null })
    : `/learner-api/me/courses/${encodeURIComponent(course.id)}/picture?v=${encodeURIComponent(course.coverVersion)}`;
