import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { type LtiSharedField } from '../audit-lti.js';
import { recordAudit, type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { idOfTry } from '../made-by-try.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { courses, ltiSharedCourses as s, ltiSharedVisits } from '../schema.js';
import { requireSeen } from '../seen-name.js';
import { type Database } from '../sign-in.js';
import { type NewPlatformKey } from './platform-keys.js';

/** The other LMS as it was filled in, or null for each part while it was not. */
const OTHER_LMS = {
  issuer: s.issuer,
  clientId: s.clientId,
  deploymentId: s.deploymentId,
  authenticationUrl: s.authenticationUrl,
  tokenUrl: s.tokenUrl,
  jwksUrl: s.jwksUrl,
};

const ROW = {
  id: s.id,
  name: s.name,
  courseId: s.courseId,
  courseTitle: courses.title,
  ...OTHER_LMS,
  sendScores: s.sendScores,
  updatedAt: s.updatedAt,
};

function read(db: Database | Transaction, organisationId: string, more?: SQL) {
  return db
    .select(ROW)
    .from(s)
    .innerJoin(courses, eq(courses.id, s.courseId))
    .where(and(eq(s.organisationId, organisationId), isNull(s.removedAt), notDeleted, more))
    .orderBy(asc(s.createdAt), asc(s.id));
}
export type LtiSharedCourseRow = Awaited<ReturnType<typeof read>>[number];

export const listLtiSharedCourses = (db: Database, organisationId: string) =>
  read(db, organisationId);

export type LtiSharedChange =
  | { status: 'saved'; shared: LtiSharedCourseRow }
  | { status: 'not_allowed' | 'not_found' | 'changed_meanwhile' | 'not_published' | 'removed' };

const one = async (tx: Transaction, organisationId: string, id: string) =>
  (await read(tx, organisationId, eq(s.id, id)))[0];

/** The course is held, so a deletion waits until this is written and then takes it along. */
async function isPublished(tx: Transaction, organisationId: string, courseId: string) {
  const [course] = await tx
    .select({ published: courses.published })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('key share');
  return course?.published;
}

interface NewShared {
  name: string;
  courseId: string;
  addKey?: string;
  /** What we sign with for this one, and nothing else. */
  key: NewPlatformKey;
}

/** Nobody can come in yet: the other LMS is filled in afterwards, once it knows our addresses. */
export function addLtiSharedCourse(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { name, courseId, addKey, key }: NewShared,
): Promise<LtiSharedChange> {
  const { organisationId } = actor;
  const id = addKey === undefined ? undefined : idOfTry('lti-shared-course', actor, addKey);
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return { status: 'not_allowed' };
    }
    const published = await isPublished(tx, organisationId, courseId);
    if (!published) {
      return { status: published === undefined ? 'not_found' : 'not_published' };
    }
    const [made] = await tx
      .insert(s)
      .values({ ...key, id, organisationId, courseId, name })
      .onConflictDoNothing()
      .returning({ id: s.id });
    if (made) {
      const about = { targetId: courseId, details: {} };
      await recordAudit(tx, actor, { action: 'course.shared_with_lms', ...about });
    }
    const shared = await one(tx, organisationId, made?.id ?? (id as string));
    return shared ? { status: 'saved', shared } : { status: 'removed' };
  });
}

export interface LtiSharedEdit {
  name?: string;
  otherLms?: { [K in keyof typeof OTHER_LMS]: string };
  sendScores?: boolean;
  /** The `updatedAt` that was shown. Left out: nothing is compared. */
  was?: string;
}

type Columns = Omit<LtiSharedEdit, 'otherLms' | 'was'> & Partial<LtiSharedEdit['otherLms']>;
const changedIn = (before: LtiSharedCourseRow, columns: Columns): LtiSharedField[] =>
  (Object.keys(columns) as (keyof Columns & LtiSharedField)[]).filter(
    (field) => columns[field] !== undefined && !isDeepStrictEqual(columns[field], before[field]),
  );

/** A way in that began under other settings is over, also for someone who is in the course now. */
const endVisits = (tx: Transaction, sharedCourseId: string) =>
  tx.delete(ltiSharedVisits).where(eq(ltiSharedVisits.sharedCourseId, sharedCourseId));

/** Nothing but a name or the scores changed: whoever is in the course may stay. */
const keepsVisits = (changed: readonly LtiSharedField[]): boolean =>
  changed.every((field) => field === 'name' || field === 'sendScores');

async function hold(tx: Transaction, organisationId: string, id: string) {
  await tx
    .select({ id: s.id })
    .from(s)
    .where(and(eq(s.id, id), eq(s.organisationId, organisationId)))
    .for('no key update');
  return one(tx, organisationId, id);
}

export function changeLtiSharedCourse(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  { otherLms, was, ...rest }: LtiSharedEdit,
): Promise<LtiSharedChange> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return { status: 'not_allowed' };
    }
    const before = await hold(tx, actor.organisationId, id);
    if (!before) {
      return { status: 'not_found' };
    }
    const columns: Columns = { ...rest, ...otherLms };
    const changed = changedIn(before, columns);
    if (changed.length === 0) {
      return { status: 'saved', shared: before };
    }
    if (was !== undefined && was !== before.updatedAt.toISOString()) {
      return { status: 'changed_meanwhile' };
    }
    requireSeen('name', rest.name, before.name);
    await tx.update(s).set(columns).where(eq(s.id, id));
    if (!keepsVisits(changed)) {
      await endVisits(tx, id);
    }
    const about = { targetId: before.courseId, details: { changed } };
    await recordAudit(tx, actor, { action: 'course.lms_sharing_changed', ...about });
    const shared = await one(tx, actor.organisationId, id);
    return shared ? { status: 'saved', shared } : { status: 'not_found' };
  });
}

/** Ends every way in at once. The accounts and what they finished stay. */
export function removeLtiSharedCourse(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'removed' | 'not_allowed' | 'not_found'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const before = await hold(tx, actor.organisationId, id);
    if (!before) {
      return 'not_found';
    }
    await tx
      .update(s)
      .set({ removedAt: sql`now()` })
      .where(eq(s.id, id));
    await endVisits(tx, id);
    const about = { targetId: before.courseId, details: {} };
    await recordAudit(tx, actor, { action: 'course.lms_sharing_ended', ...about });
    return 'removed';
  });
}
