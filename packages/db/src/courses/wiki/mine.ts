import { and, eq, not, sql } from 'drizzle-orm';
import { type LessonPictureRow } from '../../lesson-pages/pictures.js';
import { type LessonPageRow } from '../../lesson-pages/read.js';
import { courseWikis, lessonPages, lessonPictures } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type LaunchRequest } from '../launch.js';
import { findMyCourse } from '../my-course.js';
import { isEmptyPage } from './read.js';

export interface MyWikiRow extends Pick<LessonPageRow, 'doc'> {
  editedAt: string;
}

/** Only for someone who can open the course now: it is published, and their access has not ended. */
async function isOpenTo(db: Database, request: LaunchRequest): Promise<boolean> {
  const mine = await findMyCourse(db, request);
  return mine.status === 'found' && mine.course.available;
}

const written = ({ organisationId, courseId }: LaunchRequest) =>
  and(
    eq(courseWikis.courseId, courseId),
    eq(courseWikis.organisationId, organisationId),
    not(isEmptyPage),
  );

/** When it was last written on, without reading its words. Null and undefined as below. */
export async function findMyWikiDate(
  db: Database,
  request: LaunchRequest,
): Promise<Pick<MyWikiRow, 'editedAt'> | null | undefined> {
  if (!(await isOpenTo(db, request))) {
    return undefined;
  }
  const [row] = await db
    .select({ editedAt: lessonPages.updatedAt })
    .from(courseWikis)
    .innerJoin(lessonPages, eq(lessonPages.id, courseWikis.pageId))
    .where(written(request));
  return row ? { editedAt: row.editedAt.toISOString() } : null;
}

/** As it is now. Null when nothing is written, undefined for a course the person cannot open. */
export async function findMyWiki(
  db: Database,
  request: LaunchRequest,
): Promise<MyWikiRow | null | undefined> {
  if (!(await isOpenTo(db, request))) {
    return undefined;
  }
  const [row] = await db
    .select({ doc: lessonPages.doc, editedAt: lessonPages.updatedAt })
    .from(courseWikis)
    .innerJoin(lessonPages, eq(lessonPages.id, courseWikis.pageId))
    .where(written(request));
  return row ? { doc: row.doc, editedAt: row.editedAt.toISOString() } : null;
}

/** A picture on the page as it is now. One of an earlier version is for its authors only. */
export async function findMyWikiPicture(
  db: Database,
  request: LaunchRequest & { pictureId: string },
): Promise<LessonPictureRow | undefined> {
  if (!(await isOpenTo(db, request))) {
    return undefined;
  }
  const { id, contentType, bytes, organisationId } = lessonPictures;
  const [row] = await db
    .select({ id, contentType, bytes })
    .from(courseWikis)
    .innerJoin(lessonPages, eq(lessonPages.id, courseWikis.pageId))
    .innerJoin(lessonPictures, sql`${id} = any(${lessonPages.pictureIds})`)
    .where(
      and(written(request), eq(id, request.pictureId), eq(organisationId, request.organisationId)),
    );
  return row as typeof row | undefined;
}
