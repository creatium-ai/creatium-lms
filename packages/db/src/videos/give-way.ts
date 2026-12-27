import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isBusy } from '../change-by-hand.js';
import { holdCompanyStorage } from '../company-storage.js';
import { type CourseRow } from '../courses/authoring.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';

/** How long a change of a video keeps trying: as long as a change by hand waits for a lock. */
const PATIENCE_MS = 5000;

/**
 * Holds the course of an upload to the end. No key update: whoever adds a person holds the company
 * while the rules enrol them in this course, and the company is what an upload asks for next.
 */
export async function holdCourseOfUpload(
  tx: Transaction,
  organisationId: string,
  courseId: string,
): Promise<CourseRow | undefined> {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('no key update');
  return course;
}

/**
 * Asks for the company last. Whoever adds a person holds it while they wait for the rules, which a
 * change of items holds. So this stops waiting before Postgres looks for a deadlock, which it does
 * after a second and could end by stopping the other one. Only inside `givingWay`.
 */
export async function holdCompanyLast(
  tx: Transaction,
  organisationId: string,
  bytes: number,
): Promise<void> {
  await tx.execute(sql`set local lock_timeout = '300ms'`);
  await holdCompanyStorage(tx, organisationId, bytes);
}

/** Runs a change of its own from the start again, for a while, when another one was in its way. */
export async function givingWay<T>(
  db: Database,
  change: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const until = Date.now() + PATIENCE_MS;
  for (;;) {
    try {
      return await db.transaction(change);
    } catch (err) {
      if (!isBusy(err) || Date.now() >= until) {
        throw err;
      }
    }
  }
}
