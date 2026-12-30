import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { createOnce } from '../create-once.js';
import { sameId } from '../same-id.js';
import { courseItems, courseModules, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { type CourseRow } from './content-values.js';
import { bringBack } from './restore.js';

const TITLE = 'Welcome to your LMS';
const DESCRIPTION = 'A sample course. It shows what your team will see.';
const MODULE = 'Start here';
const LESSON = 'A quick look around';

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
 * is enrolled here, so it can be deleted. Setup may enroll who is invited there, and says that it
 * can only be unpublished from then on.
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
