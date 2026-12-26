import { z } from 'zod';
import { Course } from './course.js';

/** The file of a whole course, as it is downloaded and taken in again. */
export const COURSE_FILE_TYPE = 'application/zip';
/** The largest one, both ways: a course that would be larger is not made into a file. */
export const COURSE_FILE_MAX_BYTES = 512 * 1024 * 1024;

/** A new draft that was made from a file. */
export const ImportedCourse = z.object({
  course: Course,
  /** It opened an outside tool, which is registered in each LMS: it has to be chosen again. */
  toolLeftOut: z.boolean(),
});
export type ImportedCourse = z.infer<typeof ImportedCourse>;
