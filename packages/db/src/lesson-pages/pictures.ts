import { and, eq, sql } from 'drizzle-orm';
import { holdCompanyStorage } from '../company-storage.js';
import { opensLater } from '../courses/items/in-order.js';
import { isShown, THE_ITEM } from '../courses/items/shown.js';
import { findMyCourse } from '../courses/my-course.js';
import { courseItems, courses, lessonPages, lessonPictures } from '../schema.js';
import { type Database } from '../sign-in.js';
import { pictureCanBeFound } from './findable.js';

export type LessonPictureRow = Pick<
  typeof lessonPictures.$inferSelect,
  'id' | 'contentType' | 'bytes'
>;

const { id, contentType, bytes } = lessonPictures;
const picture = { id, contentType, bytes };

/** Keeps a picture for the organisation's pages. Refused once its storage is full. */
export const addLessonPicture = (
  db: Database,
  organisationId: string,
  file: Omit<LessonPictureRow, 'id'>,
): Promise<string> =>
  db.transaction(async (tx) => {
    await holdCompanyStorage(tx, organisationId, file.bytes.length);
    const [row] = await tx
      .insert(lessonPictures)
      .values({ organisationId, ...file })
      .returning({ id });
    return row.id;
  });

const isPicture = (organisationId: string, pictureId: string) =>
  and(eq(lessonPictures.id, pictureId), eq(lessonPictures.organisationId, organisationId));

/** For its authors. Undefined for a picture of another organisation, or a deleted course, too. */
export async function findLessonPicture(
  db: Database,
  organisationId: string,
  pictureId: string,
): Promise<LessonPictureRow | undefined> {
  const [forAuthors] = await db
    .select(picture)
    .from(lessonPictures)
    .where(and(isPicture(organisationId, pictureId), pictureCanBeFound));
  return forAuthors;
}

export interface PictureRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  itemId: string;
  pictureId: string;
}

/**
 * For a learner: only a picture in a page of a course they see among their own, and only once the
 * page itself can be opened.
 */
export async function findMyLessonPicture(
  db: Database,
  request: PictureRequest,
): Promise<LessonPictureRow | undefined> {
  const { organisationId, courseId, itemId, pictureId } = request;
  const mine = await findMyCourse(db, request);
  if (mine.status !== 'found' || mine.course.ended) {
    return undefined;
  }
  const [row] = await db
    .select({ ...picture, isInOrder: courses.inOrder })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .innerJoin(lessonPages, eq(lessonPages.id, courseItems.pageId))
    .innerJoin(lessonPictures, sql`${lessonPictures.id} = any(${lessonPages.pictureIds})`)
    .where(
      and(
        eq(courseItems.id, itemId),
        eq(courseItems.courseId, courseId),
        isShown(THE_ITEM),
        isPicture(organisationId, pictureId),
      ),
    );
  if (!row) {
    return undefined;
  }
  const { isInOrder, ...found } = row;
  const waits = await db.transaction((tx) => opensLater(tx, request, isInOrder));
  return waits ? undefined : found;
}
