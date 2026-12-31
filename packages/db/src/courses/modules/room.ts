import { and, eq, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';

const { courseItems, courseModules, MAX_COURSE_ITEMS, MAX_MODULE_ITEMS } = schema;

/** The items of a course that were not taken out. */
export const itemsWhere = (courseId: string) =>
  and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt));

/** The place at the end of a module, or why nothing more fits there. The caller holds the course. */
export async function roomIn(
  tx: Transaction,
  courseId: string,
  moduleId: string,
): Promise<number | 'no_place' | 'module_full' | 'course_full'> {
  const [module] = await tx
    .select({ id: courseModules.id })
    .from(courseModules)
    .where(and(eq(courseModules.id, moduleId), eq(courseModules.courseId, courseId)));
  if (!module) {
    return 'no_place';
  }
  const inModule = and(itemsWhere(courseId), eq(courseItems.moduleId, moduleId));
  const position = await tx.$count(courseItems, inModule);
  if (position >= MAX_MODULE_ITEMS) {
    return 'module_full';
  }
  if ((await tx.$count(courseItems, itemsWhere(courseId))) >= MAX_COURSE_ITEMS) {
    return 'course_full';
  }
  return position;
}
