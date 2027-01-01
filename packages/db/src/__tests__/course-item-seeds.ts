import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { NO_OPENING, type Opening } from '../courses/items/opening.js';
import { settleCourse } from '../courses/items/total.js';
import { cleanOldItems } from '../courses/modules/removed.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { seedEnrolment, type SeededEnrolment } from './course-seeds.js';
import { seedItem, seedModule, type SeededModule } from './module-seeds.js';
import { type TestDb } from './test-db.js';

const { courseItems, courseModules, courses, enrolments } = schema;

type NewItem = Partial<typeof courseItems.$inferInsert>;

const NO_CONTENT = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

export interface InModules extends SeededEnrolment {
  module: SeededModule;
  items: string[];
}

/** A person enrolled in a published course of one module that holds these items. */
export async function seedInModules(
  db: TestDb,
  organisationId: string,
  items: NewItem[],
): Promise<InModules> {
  const enrolment = await seedEnrolment(db, organisationId, NO_CONTENT);
  const { courseId } = enrolment;
  const module = await seedModule(db, { organisationId, courseId });
  const ids: string[] = [];
  for (const [position, item] of items.entries()) {
    ids.push(await seedItem(db, module, position, item));
  }
  return { ...enrolment, module, items: ids };
}

export const hideItem = (db: Database, itemId: string) =>
  db
    .update(courseItems)
    .set({ removedAt: sql`now()`, moduleId: null, videoId: null })
    .where(eq(courseItems.id, itemId));

/** Out of sight for learners, and still in the course: `hideItem` takes one out. */
export const setHidden = (db: Database, itemId: string, hidden = true) =>
  db.update(courseItems).set({ hidden }).where(eq(courseItems.id, itemId));

export const setModuleHidden = (db: Database, moduleId: string, hidden = true) =>
  db.update(courseModules).set({ hidden }).where(eq(courseModules.id, moduleId));

/** When a lesson opens; without anything, from the start. A course file's words for it. */
export const setOpening = (db: Database, itemId: string, opening: Partial<Opening> = {}) =>
  db
    .update(courseItems)
    .set({ ...NO_OPENING, ...opening })
    .where(eq(courseItems.id, itemId));

export const setModuleOpening = (db: Database, moduleId: string, opening: Partial<Opening> = {}) =>
  db
    .update(courseModules)
    .set({ ...NO_OPENING, ...opening })
    .where(eq(courseModules.id, moduleId));

/** Changes a course's items as a save does: the locks in its order, then everyone is settled. */
export const saveItems = (
  db: Database,
  { organisationId, courseId }: Pick<InModules, 'organisationId' | 'courseId'>,
  change: (tx: Transaction) => Promise<unknown>,
) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
    await tx.select().from(courses).where(eq(courses.id, courseId)).for('update');
    await change(tx);
    await settleCourse(tx, courseId);
  });

export const finishedAt = async (db: Database, enrolmentId: string): Promise<Date | null> => {
  const [row] = await db.select().from(enrolments).where(eq(enrolments.id, enrolmentId));
  return row.completedAt;
};

/** Advance only these hidden fixtures past their restore window, then use the real expiry job. */
export async function expireRemovedLessons(db: Database, ...courseIds: string[]) {
  await db
    .update(courseItems)
    .set({ removedAt: sql`now() - interval '31 days'` })
    .where(and(inArray(courseItems.courseId, courseIds), isNotNull(courseItems.removedAt)));
  return cleanOldItems(db, (_item, error) => {
    throw error;
  });
}
