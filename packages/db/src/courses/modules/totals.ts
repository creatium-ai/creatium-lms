import { and, eq, inArray, isNull } from 'drizzle-orm';
import { courseItems, courseModules, courses } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';

export interface ModuleTotals {
  modules: number;
  items: number;
  optional?: number;
}

/** How many modules and items each of these courses has. A course without modules has no entry. */
export async function moduleTotals(
  db: Database,
  rows: readonly Pick<CourseRow, 'id' | 'hasModules'>[],
): Promise<Map<string, ModuleTotals>> {
  const ids = rows.filter((course) => course.hasModules).map((course) => course.id);
  if (ids.length === 0) {
    return new Map();
  }
  const modules = db.$count(courseModules, eq(courseModules.courseId, courses.id));
  const ofCourse = and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt));
  const items = db.$count(courseItems, and(ofCourse, eq(courseItems.optional, false)));
  const optional = db.$count(courseItems, and(ofCourse, eq(courseItems.optional, true)));
  const found = await db
    .select({ id: courses.id, modules, items, optional })
    .from(courses)
    .where(inArray(courses.id, ids));
  return new Map(
    found.map(({ id, optional, ...totals }) => [id, optional ? { ...totals, optional } : totals]),
  );
}
