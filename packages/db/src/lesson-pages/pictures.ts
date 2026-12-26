import { and, eq, isNull, sql } from 'drizzle-orm';
import { holdCompanyStorage } from '../company-storage.js';
import { findMyCourse } from '../courses/my-course.js';
import { courseItems, lessonPages, lessonPictures } from '../schema.js';
import { type Database } from '../sign-in.js';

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

/** For its authors. Undefined for a picture of another organisation too. */
export async function findLessonPicture(
  db: Database,
  organisationId: string,
  pictureId: string,
): Promise<LessonPictureRow | undefined> {
  const [row] = await db
    .select(picture)
    .from(lessonPictures)
    .where(isPicture(organisationId, pictureId));
  return row;
}

export interface PictureRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  itemId: string;
  pictureId: string;
}

/** For a learner: only a picture in a page of a course they see among their own. */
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
    .select(picture)
    .from(courseItems)
    .innerJoin(lessonPages, eq(lessonPages.id, courseItems.pageId))
    .innerJoin(lessonPictures, sql`${lessonPictures.id} = any(${lessonPages.pictureIds})`)
    .where(
      and(
        eq(courseItems.id, itemId),
        eq(courseItems.courseId, courseId),
        isNull(courseItems.removedAt),
        isPicture(organisationId, pictureId),
      ),
    );
  return row;
}
