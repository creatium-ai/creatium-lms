import { inArray, sql, type SQL } from 'drizzle-orm';
import { isDeleted, notDeleted } from '../courses/not-deleted.js';
import {
  courseItems,
  courses,
  courseWikis,
  lessonPages,
  lessonPictures,
  libraryItems,
} from '../schema.js';

/** As one of its lessons, or as the page its authors write together. */
const isInCourse = (which: SQL): SQL =>
  sql`(exists (select 1 from ${courseItems} join ${courses} on ${courses.id} = ${courseItems.courseId}
    where ${courseItems.pageId} = ${lessonPages.id} and ${which})
  or exists (select 1 from ${courseWikis} join ${courses} on ${courses.id} = ${courseWikis.courseId}
    where ${courseWikis.pageId} = ${lessonPages.id} and ${which}))`;

const IS_IN_LIBRARY = sql`exists (
  select 1 from ${libraryItems} where ${libraryItems.pageId} = ${lessonPages.id})`;

/**
 * For every read of `lesson_pages`: the page of a deleted course is kept with it, and nobody may
 * find it, also once its lesson is gone for good. One that no lesson names yet is still being
 * written.
 */
export const pageCanBeFound: SQL = sql`(${isInCourse(notDeleted)} or ${IS_IN_LIBRARY}
  or (${lessonPages.courseGoneAt} is null and not ${isInCourse(isDeleted)}))`;

/** Earlier versions are kept for 90 days after they were replaced. */
export const VERSIONS_SINCE = sql`now() - interval '2160 hours'`;

// An expired version opens no picture, but until it is swept the picture still belongs to its page.
const shown = sql`(select id as page_id, organisation_id, picture_ids, true as is_kept from lesson_pages
  union all select page_id, organisation_id, picture_ids, kept_at >= ${VERSIONS_SINCE}
    from lesson_page_versions where kept_at is not null) shown`;

const opensPictures = sql`(shown.is_kept and ${pageCanBeFound})`;

const isOnPage = (which: SQL): SQL =>
  sql`exists (select 1 from ${shown} join ${lessonPages} on ${lessonPages.id} = shown.page_id
    where shown.organisation_id = ${lessonPictures.organisationId}
      and ${lessonPictures.id} = any(shown.picture_ids) and ${which})`;

/** The same for `lesson_pictures`. Copied pages show the same ones, so one such page is enough. */
export const pictureCanBeFound: SQL = sql`(${isOnPage(opensPictures)}
  or not ${isOnPage(sql`true`)})`;

/** The same for many at once, with one look through the pages: those only on hidden pages are out. */
export const picturesCanBeFound = (organisationId: string, ids: readonly string[]): SQL =>
  sql`${lessonPictures.id} not in (
    select picture from ${shown} join ${lessonPages} on ${lessonPages.id} = shown.page_id,
      unnest(shown.picture_ids) picture
    where shown.organisation_id = ${organisationId}
      and shown.picture_ids && ${sql.param(ids)}::uuid[] and ${inArray(sql`picture`, [...ids])}
    group by picture having not bool_or(${opensPictures}))`;
