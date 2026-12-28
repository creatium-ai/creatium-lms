import { z } from 'zod';
import { Course, CourseListQuery } from './course.js';
import { pageOf, PageQuery } from './paging.js';

/** How long a deleted course is kept. The database has the same number, and a test holds them equal. */
export const DELETED_COURSE_DAYS = 30;

/**
 * Which deletion of a course it is, down to the millionth of a second. It goes back as it came: a
 * Date would lose the last digits.
 */
const Deletion = z.iso.datetime({ precision: 6 });

/** A deleted course while it can still be brought back. Nothing else of the API finds it. */
export const RestorableCourse = Course.pick({ id: true, title: true, category: true }).extend({
  /** Left out unless the course is made of modules. */
  moduleCounts: Course.shape.moduleCounts,
  deletedAt: z.iso.datetime(),
  deletion: Deletion,
  /**
   * The name of who deleted it. Of someone without one it is the email address, for a caller who
   * may see people, and null for others. Null too when that person is gone, or was not a person.
   */
  deletedBy: z.string().nullable(),
  /** From then on it can go for good at any moment. */
  keptUntil: z.iso.datetime(),
});
export type RestorableCourse = z.infer<typeof RestorableCourse>;

export const RestorableCoursesQuery = PageQuery.extend(
  CourseListQuery.pick({ search: true }).shape,
);
export type RestorableCoursesQuery = z.infer<typeof RestorableCoursesQuery>;

/** The one deleted last comes first. */
export const RestorableCourseList = pageOf(RestorableCourse);
export type RestorableCourseList = z.infer<typeof RestorableCourseList>;

/** The one the caller saw. One that was restored and deleted again since has another. */
export const ForGoodQuery = z.strictObject({ deletion: Deletion });
export type ForGoodQuery = z.infer<typeof ForGoodQuery>;

/** The same for a restore. Without it the course comes back as it was deleted last. */
export const RestoreCourseQuery = ForGoodQuery.partial();
export type RestoreCourseQuery = z.infer<typeof RestoreCourseQuery>;

export const RestoredCourse = z.object({
  /** A draft again, whatever it was before. */
  course: Course,
  /** What it had and does not have again. Left out when the audit log no longer says. */
  lost: z.object({ enrolmentRules: z.int().min(0), learningPaths: z.int().min(0) }).optional(),
  /** It was an outside tool that was removed meanwhile, so it has no content now. */
  toolRemoved: z.boolean().optional(),
  /**
   * Lessons that opened an outside tool that was removed meanwhile: the titles of the first ones,
   * and how many there are. Each needs another tool before the course can be published. Left out
   * when there are none.
   */
  lessonsWithoutTool: z
    .object({ titles: z.array(z.string()).min(1).max(3), count: z.int().min(1) })
    .optional(),
});
export type RestoredCourse = z.infer<typeof RestoredCourse>;
