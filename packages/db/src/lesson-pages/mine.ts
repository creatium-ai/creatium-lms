import { and, eq } from 'drizzle-orm';
import { opensLater } from '../courses/items/in-order.js';
import { isShown, THE_ITEM } from '../courses/items/shown.js';
import { findMyCourse } from '../courses/my-course.js';
import { courseItems, courses, lessonPages } from '../schema.js';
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
  const [row] = await db
    .select({ id, revision, doc, isInOrder: courses.inOrder })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .innerJoin(lessonPages, eq(lessonPages.id, courseItems.pageId))
    .where(
      and(
        eq(courseItems.id, request.itemId),
        eq(courseItems.courseId, request.courseId),
        eq(courseItems.organisationId, request.organisationId),
        isShown(THE_ITEM),
      ),
    );
  if (!row) {
    return undefined;
  }
  const { isInOrder, ...page } = row;
  const waits = await db.transaction((tx) => opensLater(tx, request, isInOrder));
  return waits ? undefined : page;
}
