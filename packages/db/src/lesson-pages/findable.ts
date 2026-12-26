import { sql, type SQL } from 'drizzle-orm';
import { isDeleted, notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, lessonPages, lessonPictures, libraryItems } from '../schema.js';

const isInCourse = (which: SQL): SQL =>
  sql`exists (select 1 from ${courseItems} join ${courses} on ${courses.id} = ${courseItems.courseId}
    where ${courseItems.pageId} = ${lessonPages.id} and ${which})`;

const IS_IN_LIBRARY = sql`exists (
  select 1 from ${libraryItems} where ${libraryItems.pageId} = ${lessonPages.id})`;

/**
 * For every read of `lesson_pages`: the page of a deleted course is kept with it, and nobody may
 * find it, also once the course is gone for good. One that no lesson names yet is still being
 * written.
 */
export const pageCanBeFound: SQL = sql`(${isInCourse(notDeleted)} or ${IS_IN_LIBRARY}
  or (${lessonPages.courseGoneAt} is null and not ${isInCourse(isDeleted)}))`;

const isOnPage = (which: SQL): SQL =>
  sql`exists (select 1 from ${lessonPages}
    where ${lessonPages.organisationId} = ${lessonPictures.organisationId}
      and ${lessonPictures.id} = any(${lessonPages.pictureIds}) and ${which})`;

/** The same for `lesson_pictures`. Copied pages show the same ones, so one such page is enough. */
export const pictureCanBeFound: SQL = sql`(${isOnPage(pageCanBeFound)}
  or not ${isOnPage(sql`true`)})`;
