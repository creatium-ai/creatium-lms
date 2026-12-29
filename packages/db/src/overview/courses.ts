import { and, count, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courses } from '../schema.js';

export interface CourseCounts {
  published: number;
  draft: number;
}

/** Courses belong to the organisation, not to a unit, so they are never counted by unit. */
export async function countCourses(tx: Transaction, organisationId: string): Promise<CourseCounts> {
  const [row] = await tx
    .select({
      published: sql<number>`count(*) filter (where ${courses.published})`.mapWith(Number),
      all: count(),
    })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), notDeleted));
  return { published: row.published, draft: row.all - row.published };
}
