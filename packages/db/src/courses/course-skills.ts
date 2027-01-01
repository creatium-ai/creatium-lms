import { and, asc, eq } from 'drizzle-orm';
import { holdSkills } from '../assessment-skills.js';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { isHeldOpen } from '../company-access.js';
import { courses, courseSkills } from '../schema.js';
import { type Database } from '../sign-in.js';
import { notDeleted } from './not-deleted.js';

interface CourseKey {
  courseId: string;
  organisationId: string;
}

const courseOf = ({ courseId, organisationId }: CourseKey) =>
  and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted);

/** Sorted by id. Null when the company has no such course. */
export async function readCourseSkills(db: Database, key: CourseKey): Promise<string[] | null> {
  const rows = await db
    .select({ skillId: courseSkills.skillId })
    .from(courses)
    .leftJoin(courseSkills, eq(courseSkills.courseId, courses.id))
    .where(courseOf(key))
    .orderBy(asc(courseSkills.skillId));
  return rows.length === 0 ? null : rows.flatMap(({ skillId }) => skillId ?? []);
}

const sorted = (ids: readonly string[]): string[] => ids.map((id) => id.toLowerCase()).sort();
const same = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id, index) => id === right[index]);

interface Edit {
  courseId: string;
  skillIds: readonly string[];
  /** What the author saw. */
  was: readonly string[];
}

/** Changes no level of anybody: it only says what finishing the course is shown beside. */
export function saveCourseSkills(
  db: Database,
  actor: AuditActor,
  edit: Edit,
): Promise<string[] | 'not_found' | 'changed_meanwhile' | 'missing_skill'> {
  return db.transaction(async (tx) => {
    const { organisationId } = actor;
    const key = { courseId: edit.courseId, organisationId };
    if (!(await isHeldOpen(tx, organisationId))) {
      return 'not_found';
    }
    await tx.select({ id: courses.id }).from(courses).where(courseOf(key)).for('no key update');
    const current = await readCourseSkills(tx, key);
    if (!current) {
      return 'not_found';
    }
    const skillIds = sorted(edit.skillIds);
    if (same(current, skillIds)) {
      return current;
    }
    if (!same(current, sorted(edit.was))) {
      return 'changed_meanwhile';
    }
    if (!(await holdSkills(tx, organisationId, skillIds))) {
      return 'missing_skill';
    }
    await tx.delete(courseSkills).where(eq(courseSkills.courseId, key.courseId));
    if (skillIds.length > 0) {
      await tx.insert(courseSkills).values(skillIds.map((skillId) => ({ ...key, skillId })));
    }
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['skills'] },
    });
    return skillIds;
  });
}

/** A copy of a course is about the same skills. The caller holds both courses. */
export async function copyCourseSkills(tx: Transaction, from: string, to: string): Promise<void> {
  const rows = await tx.select().from(courseSkills).where(eq(courseSkills.courseId, from));
  if (rows.length > 0) {
    await tx.insert(courseSkills).values(rows.map((row) => ({ ...row, courseId: to })));
  }
}
