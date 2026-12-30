import { and, eq, isNull } from 'drizzle-orm';
import { type AuditActor, type Transaction } from './audit.js';
import { createCourse } from './courses/authoring.js';
import { deleteCourse } from './courses/delete.js';
import { notDeleted } from './courses/not-deleted.js';
import { changeCreatiumCourse, type CreatiumCourseRow } from './creatium-courses.js';
import { type CreatiumCourseFault, courses, creatiumCourses } from './schema.js';
import { type Database } from './sign-in.js';

/** Whoever asked, through the assistant they asked, long after the request itself ended. */
export const creatiumCourseActor = (course: CreatiumCourseRow): AuditActor => ({
  id: course.askedBy,
  organisationId: course.organisationId,
  requestId: null,
  ...(course.via && { via: course.via }),
});

/** Nobody changed anything about it since it was made. */
const untouched = eq(courses.updatedAt, courses.createdAt);

/** Nobody put anything in it, showed it to learners or deleted it. */
const empty = (courseId: string) =>
  and(
    eq(courses.id, courseId),
    notDeleted,
    isNull(courses.kind),
    eq(courses.hasModules, false),
    eq(courses.published, false),
  );

/**
 * The draft the lesson goes into. A draft that somebody has filled meanwhile is theirs, so the
 * lesson gets a new one. Undefined when another server took this over.
 */
export function draftForCreatiumCourse(
  db: Database,
  course: CreatiumCourseRow,
): Promise<string | undefined> {
  return db.transaction(async (tx) => {
    const now = await changeCreatiumCourse(tx, course, { claim: course.claim });
    if (!now) {
      return undefined;
    }
    if (now.courseId && (await tx.$count(courses, empty(now.courseId))) > 0) {
      return now.courseId;
    }
    // As it is by now: the author may have asked again with another description.
    const { title, description } = now;
    const draft = await createCourse(tx, creatiumCourseActor(course), {
      title,
      description,
      content: null,
    });
    await changeCreatiumCourse(tx, course, { courseId: draft?.id });
    return draft?.id;
  });
}

/**
 * Puts the lesson in its draft and is done with it, both or neither. `not_found`: the draft was
 * filled, published or deleted meanwhile, or another server took this over.
 */
export function fillCreatiumDraft<T extends { status: string }>(
  db: Database,
  course: CreatiumCourseRow,
  courseId: string,
  put: (tx: Transaction) => Promise<T>,
): Promise<T | { status: 'not_found' }> {
  return db.transaction(async (tx) => {
    // No key update, as for any package: the company is held next, and whoever adds a person holds
    // that while the rules enrol them.
    const [draft] = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(empty(courseId))
      .for('no key update');
    const mine = draft && (await changeCreatiumCourse(tx, course, { claim: course.claim }));
    if (!mine) {
      return { status: 'not_found' };
    }
    // The description may be newer than the draft. One that somebody worked on stays theirs.
    await tx
      .update(courses)
      .set({ description: mine.description })
      .where(and(eq(courses.id, courseId), untouched));
    const result = await put(tx);
    if (result.status === 'added') {
      await changeCreatiumCourse(tx, course, { status: 'ready', claim: null });
    }
    return result;
  });
}

/** Its draft, locked, while it is just as it was made. */
async function untouchedDraft(tx: Transaction, { id }: CreatiumCourseRow) {
  const [now] = await tx
    .select({ courseId: creatiumCourses.courseId })
    .from(creatiumCourses)
    .where(eq(creatiumCourses.id, id));
  const [draft] = now?.courseId
    ? await tx
        .select({ id: courses.id })
        .from(courses)
        .where(and(empty(now.courseId), untouched))
        .for('update')
    : [];
  return draft?.id;
}

/** Gives up, and takes away the draft unless somebody worked on it. */
export function failCreatiumCourse(
  db: Database,
  course: CreatiumCourseRow,
  problem: CreatiumCourseFault,
): Promise<CreatiumCourseRow | undefined> {
  return db.transaction(async (tx) => {
    const draftId = await untouchedDraft(tx, course);
    const failed = await changeCreatiumCourse(tx, course, {
      ...{ status: 'failed', problem },
      ...{ request: null, claim: null, courseId: null },
    });
    if (failed && draftId) {
      await deleteCourse(tx, creatiumCourseActor(course), draftId);
    }
    return failed;
  });
}
