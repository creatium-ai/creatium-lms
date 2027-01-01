import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { isH5p } from './rule.js';

const { scormPackages } = schema;

/** Which of these courses play H5P content now, as a course without modules. */
export async function coursesOfH5p(
  db: Database,
  organisationId: string,
  courseIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (courseIds.length === 0) {
    return new Set();
  }
  const newest = await db
    .selectDistinctOn([scormPackages.courseId], {
      courseId: scormPackages.courseId,
      isMadeWithIt: isH5p(sql`${scormPackages.scormVersion}`).mapWith(Boolean),
    })
    .from(scormPackages)
    .where(
      and(
        eq(scormPackages.organisationId, organisationId),
        inArray(scormPackages.courseId, [...courseIds]),
        isNull(scormPackages.itemId),
      ),
    )
    .orderBy(scormPackages.courseId, desc(scormPackages.version));
  return new Set(newest.flatMap((row) => (row.isMadeWithIt && row.courseId ? [row.courseId] : [])));
}
