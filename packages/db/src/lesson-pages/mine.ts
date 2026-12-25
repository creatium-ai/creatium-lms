import { and, eq, isNull } from 'drizzle-orm';
import { findMyCourse } from '../courses/my-course.js';
import { courseItems, lessonPages } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type LessonPageRow } from './read.js';

export interface ItemPageRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  itemId: string;
}

/** What is written in an item of a course the person can open now. It only reads. */
export async function findMyItemPage(
  db: Database,
  request: ItemPageRequest,
): Promise<LessonPageRow | undefined> {
  const mine = await findMyCourse(db, request);
  if (mine.status !== 'found' || !mine.course.available) {
    return undefined;
  }
  const { id, revision, doc } = lessonPages;
  const [page] = await db
    .select({ id, revision, doc })
    .from(courseItems)
    .innerJoin(lessonPages, eq(lessonPages.id, courseItems.pageId))
    .where(
      and(
        eq(courseItems.id, request.itemId),
        eq(courseItems.courseId, request.courseId),
        eq(courseItems.organisationId, request.organisationId),
        isNull(courseItems.removedAt),
      ),
    );
  return page;
}
