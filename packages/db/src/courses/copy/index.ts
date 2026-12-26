import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { holdCompanyStorage } from '../../company-storage.js';
import { coursePictures, courses, courseSurveys } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../content-values.js';
import { copyModules } from './modules.js';
import { copyPackages } from './packages.js';
import { copyTitle } from './title.js';

/** What the copy has of its own. A new column of a course is copied, unless it is named here. */
function columnsToCopy(course: CourseRow) {
  const {
    id: _id,
    published: _published,
    modulesRevision: _revision,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...kept
  } = course;
  const coverVersion = course.coverVersion === null ? null : randomUUID();
  return { ...kept, coverVersion, title: copyTitle(course.title) };
}

/** The uploaded picture takes room of its own, so it counts towards what a company may store. */
async function copyPicture(tx: Transaction, from: CourseRow, to: CourseRow): Promise<void> {
  if (to.coverVersion === null) {
    return;
  }
  const [picture] = await tx
    .select({ contentType: coursePictures.contentType, bytes: coursePictures.bytes })
    .from(coursePictures)
    .where(eq(coursePictures.courseId, from.id));
  const { id: courseId, organisationId, coverVersion: version } = to;
  await holdCompanyStorage(tx, organisationId, picture.bytes.length);
  await tx.insert(coursePictures).values({ ...picture, courseId, organisationId, version });
}

/** What it asks after it is finished, without what anyone answered. */
async function copySurvey(tx: Transaction, from: CourseRow, to: CourseRow): Promise<void> {
  const [survey] = await tx.select().from(courseSurveys).where(eq(courseSurveys.courseId, from.id));
  if (survey) {
    await tx.insert(courseSurveys).values({ ...survey, courseId: to.id, updatedAt: new Date() });
  }
}

/**
 * Makes a draft with everything an author put in a course of the actor's company: all of it, or
 * nothing. Nothing of its learners comes along: no enrolments, rules, due dates, progress or
 * scores. Nor does what it may read about a learner, which is decided for each course.
 *
 * Uploaded files are not stored twice: both courses name the same ones, and the sweeps keep a file
 * for as long as any course has it. Undefined when the company has no such course.
 */
export const copyCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
): Promise<CourseRow | undefined> =>
  db.transaction(async (tx) => {
    // Held to the end: a delete or another change waits, so its files and lessons are all there.
    const [course] = await tx
      .select()
      .from(courses)
      .where(and(eq(courses.id, id), eq(courses.organisationId, actor.organisationId)))
      .for('share');
    if (!course) {
      return undefined;
    }
    const [copy] = await tx.insert(courses).values(columnsToCopy(course)).returning();
    await copyPicture(tx, course, copy);
    await copySurvey(tx, course, copy);
    const items = await copyModules(tx, course.id, copy);
    await copyPackages(tx, actor, { from: course, to: copy, items });
    await recordAudit(tx, actor, {
      action: 'course.created',
      targetId: copy.id,
      details: { copiedFrom: course.id },
    });
    return copy;
  });
