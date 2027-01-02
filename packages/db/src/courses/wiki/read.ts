import { and, eq, isNull, sql } from 'drizzle-orm';
import { courses, courseWikis, lessonPages, lessonPageVersions, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';

export interface CourseWikiRow {
  pageId: string;
  /** Nothing is written on it yet, so its learners are not shown it. */
  isEmpty: boolean;
  editedAt: string;
  /** Null for someone who is gone, and for a page from before its writers were noted. */
  editedBy: string | null;
}

export const isEmptyPage = sql<boolean>`jsonb_array_length(${lessonPages.doc} -> 'content') = 0`;

/** For its authors. Null before anyone started it, undefined when the company has no such course. */
export async function findCourseWiki(
  db: Database,
  { organisationId, courseId }: { organisationId: string; courseId: string },
): Promise<CourseWikiRow | null | undefined> {
  const [row] = await db
    .select({
      pageId: lessonPages.id,
      isEmpty: isEmptyPage,
      editedAt: lessonPages.updatedAt,
      editedBy: users.displayName,
    })
    .from(courses)
    .leftJoin(courseWikis, eq(courseWikis.courseId, courses.id))
    .leftJoin(lessonPages, eq(lessonPages.id, courseWikis.pageId))
    // The version that is not kept yet says who is writing now.
    .leftJoin(
      lessonPageVersions,
      and(eq(lessonPageVersions.pageId, lessonPages.id), isNull(lessonPageVersions.keptAt)),
    )
    .leftJoin(
      users,
      and(eq(users.id, lessonPageVersions.authorId), eq(users.organisationId, organisationId)),
    )
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  if (!row) {
    return undefined;
  }
  const { pageId, isEmpty, editedAt, editedBy } = row;
  return pageId && editedAt
    ? { pageId, isEmpty, editedAt: editedAt.toISOString(), editedBy }
    : null;
}
