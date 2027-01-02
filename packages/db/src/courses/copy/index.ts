import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { copyCourseDiscussion } from '../../community/course-switch.js';
import { holdCompanyStorage } from '../../company-storage.js';
import {
  courseCertificateSettings,
  coursePictures,
  courses,
  courseSurveys,
  courseTerms,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAnyCategory } from '../category-lock.js';
import { type CourseRow } from '../content-values.js';
import { copyCourseSkills } from '../course-skills.js';
import { notDeleted } from '../not-deleted.js';
import { type CopiedSets, copyGroups } from './groups.js';
import { copyModules } from './modules.js';
import { copyIdOf, type CopyResult, madeBefore } from './once.js';
import { copyPackages } from './packages.js';
import { copyTitle } from './title.js';

/** What the copy has of its own. A new column of a course is copied, unless it is named here. */
function columnsToCopy(course: CourseRow, forNewPeople: boolean) {
  const {
    id: _id,
    published: _published,
    modulesRevision: _revision,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    deletedAt: _deletedAt,
    deletedBy: _deletedBy,
    ...kept
  } = course;
  const coverVersion = course.coverVersion === null ? null : randomUUID();
  // A category that is assigned to people gives them each course that is published in it.
  const category = forNewPeople ? null : course.category;
  return { ...kept, category, coverVersion, title: copyTitle(course.title) };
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

/** Whether it gives a certificate and for how long, without the certificates it gave. */
async function copyCertificateSettings(
  tx: Transaction,
  from: CourseRow,
  to: CourseRow,
): Promise<void> {
  const [settings] = await tx
    .select()
    .from(courseCertificateSettings)
    .where(eq(courseCertificateSettings.courseId, from.id));
  if (settings) {
    await tx.insert(courseCertificateSettings).values({ ...settings, courseId: to.id });
  }
}

/**
 * The words it explains, but nothing that waits or was declined. They are the author's here: who
 * once suggested one is not said again, and nobody can suggest more until the author allows it.
 */
async function copyGlossary(tx: Transaction, from: CourseRow, to: CourseRow): Promise<void> {
  const terms = await tx
    .select({ term: courseTerms.term, meaning: courseTerms.meaning })
    .from(courseTerms)
    .where(and(eq(courseTerms.courseId, from.id), eq(courseTerms.state, 'accepted')));
  if (terms.length > 0) {
    const place = {
      organisationId: to.organisationId,
      courseId: to.id,
      state: 'accepted',
    } as const;
    await tx
      .insert(courseTerms)
      .values(terms.map((words) => ({ id: randomUUID(), ...words, ...place })));
  }
}

/** What an author decided about the course that is kept in tables of its own. */
async function copySettings(tx: Transaction, from: CourseRow, to: CourseRow): Promise<CopiedSets> {
  await copyPicture(tx, from, to);
  await copySurvey(tx, from, to);
  await copyGlossary(tx, from, to);
  await copyCertificateSettings(tx, from, to);
  await copyCourseSkills(tx, from.id, to.id);
  await copyCourseDiscussion(tx, from.id, to);
  return copyGroups(tx, from, to);
}

export interface CopyAsked {
  key?: string;
  /** In no category, so nobody gets the copy through one. */
  forNewPeople?: boolean;
}

/**
 * Makes a draft with everything an author put in a course of the actor's company: all of it, or
 * nothing. Nothing of its learners comes along: no enrolments, rules, due dates, progress or
 * scores. Nor does what it may read about a learner, which is decided for each course. Its groups
 * and sets of them come by name, without anyone in them.
 *
 * Uploaded files are not stored twice: both courses name the same ones, and the sweeps keep a file
 * for as long as any course has it. Undefined when the company has no such course, or has deleted
 * it.
 *
 * With a `key`, asking again answers with the copy made the first time, as it is by now, and makes
 * and records nothing. `copy_deleted` when that copy has been deleted since.
 */
export const copyCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
  { key, forNewPeople = false }: CopyAsked = {},
): Promise<CopyResult> =>
  db.transaction(async (tx) => {
    const copyId = key === undefined ? undefined : copyIdOf(actor, id, key, forNewPeople);
    const before = copyId === undefined ? undefined : await madeBefore(tx, actor, copyId);
    if (before) {
      return before;
    }
    // Before the course is read: a rename of its category would not find a copy that is not final.
    await holdAnyCategory(tx, actor.organisationId);
    // Held to the end: a delete or another change waits, so its files and lessons are all there.
    const [course] = await tx
      .select()
      .from(courses)
      .where(and(eq(courses.id, id), eq(courses.organisationId, actor.organisationId), notDeleted))
      .for('share');
    if (!course) {
      return undefined;
    }
    // A first try that is still running is waited for here: the id is taken once it ends.
    const [copy] = await tx
      .insert(courses)
      .values({ ...columnsToCopy(course, forNewPeople), id: copyId })
      .onConflictDoNothing()
      .returning();
    if (!copy) {
      return copyId === undefined ? undefined : madeBefore(tx, actor, copyId);
    }
    const sets = await copySettings(tx, course, copy);
    const items = await copyModules(tx, course.id, copy, sets);
    await copyPackages(tx, actor, { from: course, to: copy, items });
    await recordAudit(tx, actor, {
      action: 'course.created',
      targetId: copy.id,
      details: { copiedFrom: course.id },
    });
    return { course: copy, isNew: true };
  });
