import { sql, type SQL } from 'drizzle-orm';
import { isDeleted, notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, lessonFiles, libraryItems } from '../schema.js';

const isInCourse = (which: SQL): SQL =>
  sql`exists (select 1 from ${courseItems} join ${courses} on ${courses.id} = ${courseItems.courseId}
    where (${courseItems.fileId} = ${lessonFiles.id}
      or ${courseItems.moreFileIds} @> array[${lessonFiles.id}]) and ${which})`;

const IS_IN_LIBRARY = sql`exists (
  select 1 from ${libraryItems} where ${libraryItems.fileId} = ${lessonFiles.id})`;

/**
 * For every read of `lesson_files` for people, as `pageCanBeFound` is for pages: the file of a
 * deleted course is kept with it, and nobody may find it, nor once that course is gone for good. One
 * that no lesson names yet still waits for its own.
 */
export const fileCanBeFound: SQL = sql`(${isInCourse(notDeleted)} or ${IS_IN_LIBRARY}
  or (${lessonFiles.courseGoneAt} is null and not ${isInCourse(isDeleted)}))`;
