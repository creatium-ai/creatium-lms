import { and, eq, min, ne, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdCategoriesAlone } from './category-lock.js';
import { isNamed } from './course-list.js';
import { notDeleted } from './not-deleted.js';

const { courses } = schema;

export interface RenameCategory {
  from: string;
  to: string;
  /** The caller knows that `to` is in use, and that the two become one. */
  merge?: boolean;
}

export type RenameCategoryResult =
  | { status: 'renamed'; category: string; courses: number; merged: boolean }
  /** No course is in it: it was renamed meanwhile, or its last course left. */
  | { status: 'not_found' }
  | { status: 'in_use' };

const inCategory = (organisationId: string, name: string) =>
  and(eq(courses.organisationId, organisationId), isNamed(name));

/** As the list shows it, or null when no course is in it. A deleted one is in no list. */
async function shownName(tx: Transaction, organisationId: string, name: string) {
  const [{ shown }] = await tx
    .select({ shown: min(courses.category) })
    .from(courses)
    .where(and(inCategory(organisationId, name), notDeleted));
  return shown;
}

/** Another category that has the new name already. The same one written otherwise is no other. */
async function takenName(tx: Transaction, organisationId: string, { from, to }: RenameCategory) {
  const [{ isOther }] = await tx
    .select({ isOther: sql<boolean>`lower(${from}) <> lower(${to})` })
    .from(sql`(select 1) as one`);
  return isOther ? shownName(tx, organisationId, to) : null;
}

/**
 * Files every course of a category under another name, which may be one that is in use. Deleted ones
 * too, without counting them: a course that comes back must not bring the old name along.
 */
export const renameCourseCategory = (
  db: Database,
  actor: AuditActor,
  asked: RenameCategory,
): Promise<RenameCategoryResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    await holdCategoriesAlone(tx, organisationId);
    const before = await shownName(tx, organisationId, asked.from);
    if (before === null) {
      return { status: 'not_found' };
    }
    const taken = await takenName(tx, organisationId, asked);
    if (taken !== null && !asked.merge) {
      return { status: 'in_use' };
    }
    const category = taken ?? asked.to;
    const changed = await tx
      .update(courses)
      .set({ category, updatedAt: sql`now()` })
      .where(and(inCategory(organisationId, asked.from), ne(courses.category, category)))
      .returning({ deletedAt: courses.deletedAt });
    const count = changed.filter(({ deletedAt }) => deletedAt === null).length;
    if (count > 0) {
      const details = { category, previousCategory: before, courses: String(count) };
      const about = { targetId: organisationId, details };
      await recordAudit(tx, actor, { action: 'course.category_renamed', ...about });
    }
    return { status: 'renamed', category, courses: count, merged: taken !== null };
  });
