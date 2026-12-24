import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { SAMPLE_ORGANISATION_ID } from '../sample-data/ids.js';
import { organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { type CourseRow } from './content-values.js';
import { addReadyCourses, readyCourseId, type ReadyCourse } from './ready-courses.js';

type ReadyCourses = readonly [ReadyCourse, ...ReadyCourse[]];

/** An open company that was never given its ready courses. */
const waiting = and(isNull(organisations.readyCoursesAt), isNull(organisations.closedAt));

/**
 * Holds the company until the transaction ends, so a second giver waits and then finds it done.
 * With `skip`, a company someone else is busy with counts as done.
 */
async function holdWaiting(tx: Transaction, organisationId: string, skip: boolean) {
  const [held] = await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(eq(organisations.id, organisationId), waiting))
    .for('no key update', skip ? { skipLocked: true } : {});
  return held !== undefined;
}

/**
 * Gives the actor's company the ready courses, once in its life: whatever its admins delete or
 * rename afterwards stays that way. The courses and the note that they were given are saved
 * together. Answers whether they were given now.
 */
export function giveReadyCourses(
  db: Database,
  actor: AuditActor,
  ready: ReadyCourses,
  { skipBusy = false }: { skipBusy?: boolean } = {},
): Promise<boolean> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    if (!(await holdWaiting(tx, organisationId, skipBusy))) {
      return false;
    }
    await addReadyCourses(tx, actor, ready);
    await tx
      .update(organisations)
      .set({ readyCoursesAt: new Date() })
      .where(eq(organisations.id, organisationId));
    return true;
  });
}

/** The first of the ready courses the company still has, under whatever name. */
export async function firstReadyCourse(
  db: Database,
  organisationId: string,
  ready: ReadyCourses,
): Promise<CourseRow | undefined> {
  for (const course of ready) {
    const found = await findCourse(db, organisationId, readyCourseId(organisationId, course));
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Oldest first. Never the sample organisation: removing it stops at rows it did not write. */
export async function companiesWithoutReadyCourses(db: Database): Promise<string[]> {
  const found = await db
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(waiting, ne(organisations.id, SAMPLE_ORGANISATION_ID)))
    .orderBy(asc(organisations.createdAt), asc(organisations.id));
  return found.map(({ id }) => id);
}
