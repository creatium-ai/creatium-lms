import { createHash } from 'node:crypto';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { createOnce } from '../create-once.js';
import { courseItems, courseModules, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { type CourseRow } from './content-values.js';
import { bringBack } from './restore.js';

const TITLE = 'Welcome to your LMS';
const DESCRIPTION = 'A sample course. It shows what your team will see.';
const MODULE = 'Start here';
const LESSON = 'A quick look around';

/** The same id each time for the same words, so asking twice cannot make two. */
export function sameId(...words: readonly string[]): string {
  const bytes = createHash('sha256').update(words.join(':')).digest();
  // Marked as a version 8 UUID, the version for ids made in a way of one's own.
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * For a uuid that a caller sends, before it is one of the words of an id: in capitals it is the same
 * uuid. Not for other words: a title keeps its letters.
 */
export const inSmallLetters = (sent: string): string => sent.toLowerCase();

export const sampleCourseId = (organisationId: string): string =>
  sameId('sample-course', organisationId);

type NewCourse = typeof courses.$inferInsert;

/** Adds one published course under a fixed id. Undefined when it is there already. */
export async function addPublished(
  tx: Transaction,
  actor: AuditActor,
  values: Omit<NewCourse, 'organisationId' | 'published'> & { id: string },
): Promise<CourseRow | undefined> {
  const { organisationId } = actor;
  const [course] = await tx
    .insert(courses)
    .values({ ...values, organisationId, published: true })
    .onConflictDoNothing()
    .returning();
  if (course) {
    const about = { targetId: course.id, details: {} };
    await recordAudit(tx, actor, { action: 'course.created', ...about });
    await recordAudit(tx, actor, { action: 'course.published', ...about });
  }
  return course;
}

async function addLesson(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  contentUrl: string,
): Promise<void> {
  const mine = { organisationId, courseId, position: 0 };
  const [{ id: moduleId }] = await tx
    .insert(courseModules)
    .values({ ...mine, title: MODULE })
    .returning({ id: courseModules.id });
  const lesson = { title: LESSON, kind: 'link', contentUrl, completionRule: 'on_confirm' } as const;
  await tx.insert(courseItems).values({ ...mine, moduleId, ...lesson });
}

/**
 * Adds one published course whose only lesson is a page the web app ships, or answers the one that
 * is there. It has a module, as the admin's list leaves out a course that is a single link. Nobody
 * is enrolled: a course with enrolments cannot be deleted, and this one must be.
 */
export async function addSampleCourse(
  db: Database,
  actor: AuditActor,
  contentUrl: string,
): Promise<CourseRow> {
  const id = sampleCourseId(actor.organisationId);
  const once = async (): Promise<CourseRow | undefined> => {
    const made = await db.transaction(async (tx) => {
      const values = { id, title: TITLE, description: DESCRIPTION, hasModules: true };
      const course = await addPublished(tx, actor, values);
      if (course) {
        await addLesson(tx, course, contentUrl);
      }
      return course;
    });
    if (!made) {
      await bringBack(db, actor, id);
    }
    return made ?? findCourse(db, actor.organisationId, id);
  };
  // No foreign key here can be missing, so there is no other answer than the course.
  return createOnce<CourseRow, never>(once, {}) as Promise<CourseRow>;
}
