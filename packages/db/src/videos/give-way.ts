import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isBusy } from '../change-by-hand.js';
import { holdCompanyStorage } from '../company-storage.js';
import { type CourseRow } from '../courses/authoring.js';
import { holdForItems } from '../courses/modules/publish.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';

/**
 * How long a change of a video keeps trying, from the first time that another one was in its way.
 * Long, as a busy course or company is no reason to fail one whose file has all come in.
 */
const PATIENCE_MS = 30_000;

/**
 * From here on it stops waiting for a lock before Postgres looks for a deadlock, which it does after
 * a second and could end by stopping the other one. Only inside `givingWay`, which tries again.
 */
const waitShortly = (tx: Transaction) => tx.execute(sql`set local lock_timeout = '300ms'`);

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
 * The same for an upload that changes the items of the course, which wants the rules held first. The
 * wait for the rules can be long: nothing is held yet. The one for the course cannot. Whoever has it
 * may want the company, and whoever has that, as they add a person, the rules.
 */
export async function holdItemsOfUpload(
  tx: Transaction,
  organisationId: string,
  courseId: string,
): Promise<CourseRow | undefined> {
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  await waitShortly(tx);
  return holdForItems(tx, organisationId, courseId);
}

/**
 * Asks for the company last. Whoever adds a person holds it while they wait for the rules, which a
 * change of items holds. Only inside `givingWay`.
 */
export async function holdCompanyLast(
  tx: Transaction,
  organisationId: string,
  bytes: number,
): Promise<void> {
  await waitShortly(tx);
  await holdCompanyStorage(tx, organisationId, bytes);
}

/** Runs a change of its own from the start again, for a while, when another one was in its way. */
export async function givingWay<T>(
  db: Database,
  change: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let until: number | undefined;
  for (;;) {
    try {
      return await db.transaction(change);
    } catch (err) {
      until ??= Date.now() + PATIENCE_MS;
      if (!isBusy(err) || Date.now() >= until) {
        throw err;
      }
    }
  }
}
