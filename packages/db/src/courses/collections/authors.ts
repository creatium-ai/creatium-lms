import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { collectionEntries, courses, enrolments } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { enrolmentOfAttempt } from '../access.js';
import { type EnrolmentKey } from '../enrolment-page.js';
import { type LearningEvent } from '../events.js';
import { holdAttempt } from '../items/total.js';
import { notDeleted } from '../not-deleted.js';
import { type Page } from '../paging.js';
import { type EntriesPage, findEntry, type FoundEntry, listEntries } from './rows.js';
import { settleAttempt } from './settle.js';

export interface CourseEntriesRequest extends EntriesPage {
  organisationId: string;
  courseId: string;
  show: 'waiting' | 'shown';
}

const SHOWN = {
  waiting: isNull(collectionEntries.approvedAt),
  shown: isNotNull(collectionEntries.approvedAt),
} as const;

/** The entries in every collection of a course. Undefined for a course the company does not have. */
export async function listCourseEntries(
  db: Database,
  { organisationId, courseId, show, ...page }: CourseEntriesRequest,
): Promise<Page<FoundEntry, EnrolmentKey> | undefined> {
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  const where = and(eq(enrolments.courseId, courseId), SHOWN[show]);
  return course && listEntries(db, organisationId, where, page);
}

export interface CourseEntryAt {
  courseId: string;
  entryId: string;
}

const entryAt = (db: Database, organisationId: string, { courseId, entryId }: CourseEntryAt) =>
  findEntry(db, organisationId, entryId, eq(enrolments.courseId, courseId));

/** The attempt, the enrolment and then the entry: the order of every writer. */
async function holdEntry(tx: Transaction, { organisationId }: AuditActor, at: CourseEntryAt) {
  const early = await entryAt(tx, organisationId, at);
  if (!early) {
    return undefined;
  }
  const attemptId = sql`${early.entry.attemptId}::uuid`;
  await holdAttempt(tx, attemptId);
  await tx.execute(sql`select 1 from enrolments
    where id = ${enrolmentOfAttempt(attemptId)} for no key update`);
  await tx.execute(sql`select 1 from collection_entries where id = ${at.entryId} for update`);
  return entryAt(tx, organisationId, at);
}

const isPublished = (tx: Transaction, courseId: string): Promise<number> =>
  tx.$count(courses, and(eq(courses.id, courseId), eq(courses.published, true), notDeleted));

export type ApproveResult =
  | { status: 'saved'; entry: FoundEntry; events: LearningEvent[] }
  /** `changed`: its writer changed it since the caller read it. */
  | { status: 'not_found' | 'not_published' | 'changed' };

/** Lets an entry in, as the caller read it. It can complete the lesson of who wrote it. */
export const approveEntry = (
  db: Database,
  actor: AuditActor,
  { was, ...at }: CourseEntryAt & { was: Date },
): Promise<ApproveResult> =>
  db.transaction(async (tx) => {
    const found = await holdEntry(tx, actor, at);
    if (!found) {
      return { status: 'not_found' };
    }
    const { entry, writer, lesson, form, past } = found;
    if (entry.updatedAt.getTime() !== was.getTime()) {
      return { status: 'changed' };
    }
    if (entry.approvedAt !== null) {
      return { status: 'saved', entry: found, events: [] };
    }
    if (!(await isPublished(tx, at.courseId))) {
      return { status: 'not_published' };
    }
    await tx
      .update(collectionEntries)
      .set({ approvedAt: sql`now()` })
      .where(eq(collectionEntries.id, entry.id));
    await recordAudit(tx, actor, {
      action: 'enrolment.entry_approved',
      targetId: writer.id,
      details: { courseId: at.courseId, itemId: lesson.id },
    });
    // A round set aside is over: nothing in it completes the lesson or the course now.
    const attempt = past ? undefined : await settleAttempt(tx, entry.attemptId, form, 'trainer');
    const entryNow = { ...found, entry: { ...entry, approvedAt: new Date() } };
    return { status: 'saved', entry: entryNow, events: attempt?.events ?? [] };
  });

/** Takes an entry out for good. The record says whose it was, and nothing of what was in it. */
export const removeEntry = (
  db: Database,
  actor: AuditActor,
  at: CourseEntryAt,
): Promise<{ status: 'removed' | 'not_found' }> =>
  db.transaction(async (tx) => {
    const found = await holdEntry(tx, actor, at);
    if (!found) {
      return { status: 'not_found' };
    }
    await tx.delete(collectionEntries).where(eq(collectionEntries.id, found.entry.id));
    await recordAudit(tx, actor, {
      action: 'enrolment.entry_removed',
      targetId: found.writer.id,
      details: { courseId: at.courseId, itemId: found.lesson.id },
    });
    return { status: 'removed' };
  });
