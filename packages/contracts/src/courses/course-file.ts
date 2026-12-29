import { z } from 'zod';
import { Course } from './course.js';

/** The file of a whole course, as it is downloaded and taken in again. */
export const COURSE_FILE_TYPE = 'application/zip';
/** The largest one, both ways: a course that would be larger is not made into a file. */
export const COURSE_FILE_MAX_BYTES = 512 * 1024 * 1024;

export const ImportCourseQuery = z.object({
  /**
   * Stands for one press of a person. Sent again with it, the answer is the course that was made the
   * first time. Without it, each file that is sent makes a course. Capitals make no other key.
   */
  key: z.guid().toLowerCase().optional(),
});
export type ImportCourseQuery = z.infer<typeof ImportCourseQuery>;

/** A new draft that was made from a file. */
export const ImportedCourse = z.object({
  course: Course,
  /**
   * What opened an outside tool. A tool is registered in each LMS, so these lessons are not in the
   * new course. `module` is null for a course that was one tool itself: it has no content yet.
   */
  toolsLeftOut: z.array(z.object({ module: z.string().nullable(), title: z.string() })),
});
export type ImportedCourse = z.infer<typeof ImportedCourse>;
