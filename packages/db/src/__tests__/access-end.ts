import { and, eq, sql } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { type TestDb } from './test-db.js';

export interface Enrolled {
  userId: string;
  courseId: string;
}

/** A minute past, and a minute still to go, by the database's clock. */
export const ENDED = -1;
export const OPEN = 1;

/** Ends a person's access this many minutes from now; null takes the end away. */
export async function setEnd(
  db: TestDb,
  { userId, courseId }: Enrolled,
  minutes: number | null,
): Promise<void> {
  const endsAt = minutes === null ? null : sql`now() + make_interval(mins => ${minutes}::int)`;
  await db
    .update(enrolments)
    .set({ endsAt })
    .where(and(eq(enrolments.userId, userId), eq(enrolments.courseId, courseId)));
}
