import { and, eq, inArray, isNull } from 'drizzle-orm';
import { lessonMarks } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type Rounds } from './scores.js';

/**
 * The lessons somebody marked as completed by hand, for each of these enrollments that has one. As
 * with a score, one from before they renewed their certificate stands, unless `this_round` is asked. Whoever asks has already
 * checked that the enrollments may be read.
 */
export async function listMarkedLessons(
  db: Database,
  organisationId: string,
  enrolmentIds: readonly string[],
  rounds: Rounds = 'all',
): Promise<Map<string, Set<string>>> {
  const marked = new Map<string, Set<string>>();
  if (enrolmentIds.length === 0) {
    return marked;
  }
  const rows = await db
    .select({ enrolmentId: lessonMarks.enrolmentId, itemId: lessonMarks.itemId })
    .from(lessonMarks)
    .where(
      and(
        eq(lessonMarks.organisationId, organisationId),
        inArray(lessonMarks.enrolmentId, [...enrolmentIds]),
        rounds === 'this_round' ? isNull(lessonMarks.setAsideAt) : undefined,
      ),
    );
  for (const { enrolmentId, itemId } of rows) {
    marked.set(enrolmentId, (marked.get(enrolmentId) ?? new Set()).add(itemId));
  }
  return marked;
}
