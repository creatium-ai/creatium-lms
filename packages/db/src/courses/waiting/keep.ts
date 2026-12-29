import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { courses, lessonPages, waitingCourseChanges } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../content-values.js';
import { detailsRevision } from '../details-revision.js';
import { notDeleted } from '../not-deleted.js';
import { isOver, isWaiting } from './rows.js';

/** At most this many changes of one course wait at a time. */
export const MAX_WAITING_CHANGES = 20;

/** What a change was made from, as whoever asks for it read it. */
export type MadeFrom =
  | { about: 'details'; revision: string }
  | { about: 'outline'; revision: number }
  | { about: 'page'; pageId: string; revision: number };

export interface NewWaitingChange {
  courseId: string;
  from: MadeFrom;
  change: Record<string, unknown>;
}

/** Whoever asks through an assistant: a change that waits always comes from one. */
export type AssistedActor = AuditActor & Required<Pick<AuditActor, 'via'>>;

/**
 * `not_published`: nobody learns from the course now, so nothing has to wait. `changed`: what it
 * was made from is something else by now. `another_waits`: a change of the same thing is not
 * decided on yet.
 */
export type KeepResult =
  | { status: 'waits'; id: string }
  | { status: 'not_found' | 'not_published' | 'changed' | 'another_waits' | 'too_many' };

const aboutOf = (from: MadeFrom): string =>
  from.about === 'page' ? `page:${from.pageId.toLowerCase()}` : from.about;

/** Held to the end, so that two changes of one course are counted one after the other. */
async function holdCourse(tx: Transaction, organisationId: string, id: string) {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted))
    .for('no key update');
  return course as CourseRow | undefined;
}

async function isAsRead(tx: Transaction, course: CourseRow, from: MadeFrom): Promise<boolean> {
  if (from.about === 'details') {
    return detailsRevision(course) === from.revision;
  }
  if (from.about === 'outline') {
    return course.modulesRevision === from.revision;
  }
  const [page] = await tx
    .select({ revision: lessonPages.revision })
    .from(lessonPages)
    .where(
      and(eq(lessonPages.id, from.pageId), eq(lessonPages.organisationId, course.organisationId)),
    );
  return (page as typeof page | undefined)?.revision === from.revision;
}

interface Waiting {
  id: string;
  about: string;
  /** This person asked for this very change before. */
  isSame: boolean;
}

/** Those whose time is over go first: they would still stand in the way of a new one. */
async function waitingOf(
  tx: Transaction,
  actor: AuditActor,
  { courseId, change }: NewWaitingChange,
): Promise<Waiting[]> {
  const { id, about, askedBy, change: kept } = waitingCourseChanges;
  const ofCourse = and(eq(waitingCourseChanges.courseId, courseId), isWaiting);
  await tx.delete(waitingCourseChanges).where(and(ofCourse, isOver));
  const isSame = sql<boolean>`${askedBy} is not distinct from ${actor.id}::uuid
    and ${kept} = ${JSON.stringify(change)}::jsonb`;
  return tx.select({ id, about, isSame }).from(waitingCourseChanges).where(ofCourse);
}

/**
 * Keeps a change of a published course until a person decides on it. The same one asked for again,
 * as after a lost answer, is the one that waits already.
 */
export const keepWaitingChange = (
  db: Database,
  actor: AssistedActor,
  asked: NewWaitingChange,
): Promise<KeepResult> =>
  db.transaction(async (tx) => {
    const course = await holdCourse(tx, actor.organisationId, asked.courseId);
    if (!course) {
      return { status: 'not_found' };
    }
    if (!course.published) {
      return { status: 'not_published' };
    }
    const about = aboutOf(asked.from);
    const waiting = await waitingOf(tx, actor, asked);
    const there = waiting.find((row) => row.about === about);
    if (there) {
      return there.isSame ? { status: 'waits', id: there.id } : { status: 'another_waits' };
    }
    if (waiting.length >= MAX_WAITING_CHANGES) {
      return { status: 'too_many' };
    }
    return (await isAsRead(tx, course, asked.from))
      ? { status: 'waits', id: await insert(tx, actor, asked, about) }
      : { status: 'changed' };
  });

async function insert(
  tx: Transaction,
  actor: AssistedActor,
  { courseId, from, change }: NewWaitingChange,
  about: string,
): Promise<string> {
  const { organisationId, id: askedBy, via } = actor;
  const modulesRevision = from.about === 'outline' ? from.revision : null;
  const [{ id }] = await tx
    .insert(waitingCourseChanges)
    .values({ organisationId, courseId, about, change, modulesRevision, askedBy, via })
    .returning({ id: waitingCourseChanges.id });
  await recordAudit(tx, actor, {
    action: 'course.change_waiting',
    targetId: courseId,
    details: { changeId: id },
  });
  return id;
}
