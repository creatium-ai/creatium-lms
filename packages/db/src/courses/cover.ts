import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { recordChange } from './change-records.js';
import { type ChangedMeanwhile } from './changed-meanwhile.js';
import { type CourseRow } from './content-values.js';
import { courseInScope } from './course-scope.js';
import { notDeleted } from './not-deleted.js';
import { refuseUnseen, unlessLive, type PublishedMeanwhile } from './published-meanwhile.js';

const { coursePictures, courses } = schema;

/** Which picture was chosen for a course, for a read of `courses`. */
export const coverColumns = { coverPhoto: courses.coverPhoto, coverVersion: courses.coverVersion };
export type CoverRow = Pick<CourseRow, 'coverPhoto' | 'coverVersion'>;

export type CoursePictureRow = Pick<
  typeof coursePictures.$inferSelect,
  'version' | 'contentType' | 'bytes'
>;
export type NewCoursePicture = Pick<CoursePictureRow, 'contentType' | 'bytes'>;

type Chosen = Partial<Pick<CourseRow, 'thumbnailUrl' | 'coverPhoto'>>;

/** A course has one picture, so a chosen one takes the place of any other. */
export function inPlaceOfOthers({ thumbnailUrl, coverPhoto }: Chosen): Partial<CourseRow> {
  if (coverPhoto) {
    return { thumbnailUrl: null, coverPhoto, coverVersion: null };
  }
  return thumbnailUrl ? { thumbnailUrl, coverPhoto: null, coverVersion: null } : {};
}

const pictureOf = (organisationId: string, courseId: string) =>
  and(eq(coursePictures.courseId, courseId), eq(coursePictures.organisationId, organisationId));

/** Deletes the uploaded file of a course that no longer points at one. */
export async function dropPicture(tx: Transaction, course: CourseRow): Promise<void> {
  if (course.coverVersion === null) {
    await tx.delete(coursePictures).where(pictureOf(course.organisationId, course.id));
  }
}

/**
 * The uploaded picture of a course. Undefined without one, for a course of another organisation,
 * and for one that `scope` does not cover.
 */
export async function findCoursePicture(
  db: Database,
  organisationId: string,
  courseId: string,
  scope?: UnitScope,
): Promise<CoursePictureRow | undefined> {
  const { version, contentType, bytes } = coursePictures;
  const [row] = await db
    .select({ version, contentType, bytes })
    .from(coursePictures)
    .innerJoin(courses, and(eq(courses.id, coursePictures.courseId), notDeleted))
    .where(
      and(
        pictureOf(organisationId, courseId),
        scope && courseInScope(scope, coursePictures.courseId),
      ),
    );
  return row;
}

type WriteCover = (tx: Transaction, course: CourseRow) => Promise<Partial<CourseRow>>;

async function changeCoverIn(
  tx: Transaction,
  actor: AuditActor,
  courseId: string,
  write: WriteCover,
): Promise<CourseRow | undefined> {
  const { organisationId } = actor;
  const mine = and(
    eq(courses.id, courseId),
    eq(courses.organisationId, organisationId),
    notDeleted,
  );
  // No key update: enrolment may hold the company before referencing this course.
  const [before] = await tx.select().from(courses).where(mine).for('no key update');
  if (!before) {
    return undefined;
  }
  const change = await write(tx, before);
  if (Object.keys(change).length === 0) {
    return before;
  }
  const [after] = await tx
    .update(courses)
    .set({ ...change, updatedAt: sql`now()` })
    .where(mine)
    .returning();
  await recordChange(tx, actor, before, after);
  return after;
}

/** Points the course at another picture and records it. Undefined when there is no such course. */
export const changeCover = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  write: WriteCover,
): Promise<CourseRow | undefined> =>
  db.transaction((tx) => changeCoverIn(tx, actor, courseId, write));

/** Stores the file, under a new version so no browser keeps showing the old one. */
export async function putPicture(
  tx: Transaction,
  organisationId: string,
  courseId: string,
  picture: NewCoursePicture,
): Promise<Partial<CourseRow>> {
  await holdCompanyStorage(tx, organisationId, picture.bytes.length, { courseId });
  const row = { ...picture, version: randomUUID() };
  await tx
    .insert(coursePictures)
    .values({ courseId, organisationId, ...row })
    .onConflictDoUpdate({
      target: coursePictures.courseId,
      set: { ...row, updatedAt: sql`now()` },
    });
  return { coverVersion: row.version, coverPhoto: null, thumbnailUrl: null };
}

/** Check publication and the cover version under the same lock as the file and storage writes. */
export async function saveCoursePicture(
  db: Database,
  actor: AuditActor,
  courseId: string,
  picture: NewCoursePicture,
  seen: { coverVersion?: string | null; wasPublished?: boolean } = {},
): Promise<CourseRow | ChangedMeanwhile | PublishedMeanwhile | undefined> {
  const { coverVersion, wasPublished } = seen;
  let changed = false;
  const saved = await unlessLive(db, (tx) =>
    changeCoverIn(tx, actor, courseId, async (_, course) => {
      if (coverVersion !== undefined && course.coverVersion !== coverVersion) {
        // A replay after a lost answer changes nothing, even if the course is now live.
        const stored = await findCoursePicture(tx, actor.organisationId, courseId);
        if (
          stored &&
          stored.version === course.coverVersion &&
          stored.contentType === picture.contentType &&
          stored.bytes.equals(picture.bytes)
        ) {
          return {};
        }
        refuseUnseen(course.published, wasPublished);
        changed = true;
        return {};
      }
      refuseUnseen(course.published, wasPublished);
      return putPicture(tx, actor.organisationId, courseId, picture);
    }),
  );
  return changed ? { status: 'changed_meanwhile', fields: ['coverVersion'] } : saved;
}

/** Check the version and publication under the same course lock as the removal. */
export async function removeCoursePicture(
  db: Database,
  actor: AuditActor,
  courseId: string,
  { coverVersion, wasPublished }: { coverVersion?: string; wasPublished?: boolean } = {},
): Promise<CourseRow | ChangedMeanwhile | PublishedMeanwhile | undefined> {
  let changed = false;
  const saved = await unlessLive(db, (tx) =>
    changeCoverIn(tx, actor, courseId, async (_, course) => {
      // The first request may have succeeded even if its answer was lost.
      if (course.coverVersion === null) {
        return {};
      }
      refuseUnseen(course.published, wasPublished);
      if (coverVersion !== undefined && course.coverVersion !== coverVersion) {
        changed = true;
        return {};
      }
      await tx.delete(coursePictures).where(pictureOf(actor.organisationId, courseId));
      return { coverVersion: null };
    }),
  );
  return changed ? { status: 'changed_meanwhile', fields: ['coverVersion'] } : saved;
}
