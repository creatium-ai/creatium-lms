import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { readInTime } from '../audit-log/time-limit.js';
import { type AuditPosition } from '../audit-log/types.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, learningEvents, users, type LearningEventKind } from '../schema.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';

/** How long a page may take before the search is refused as too broad. */
export const LEARNING_LOG_TIMEOUT_MS = 3000;

/** Times are ISO 8601 text with an offset, already checked; they reach Postgres as text. */
export interface LearningLogFilter {
  /** Whose learning the reader may see. */
  scope: UnitScope;
  userId?: string;
  courseId?: string;
  kind?: LearningEventKind;
  from?: string;
  to?: string;
  limit: number;
  after?: AuditPosition;
}

export interface LearningRecord {
  id: string;
  /** UTC, to the microsecond. */
  at: string;
  kind: LearningEventKind;
  /** The email only for someone without a name, as in the other reports. */
  person: { id: string; displayName: string | null; email: string | null };
  course: { id: string; title: string };
  /** Null for a course without lessons, and when the whole course was completed. */
  lesson: { id: string; title: string } | null;
}

export type LearningLogOutcome =
  { page: { events: LearningRecord[]; next: AuditPosition | null } } | { refused: 'too_broad' };

const e = learningEvents;

const EMAIL = sql<string | null>`case when ${users.displayName} is null then ${users.email} end`;

// Postgres keeps microseconds and a JS Date does not, so the time leaves the database as text.
const AT = sql<string>`to_char(${e.happenedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function matching(filter: LearningLogFilter): SQL | undefined {
  const { scope, userId, courseId, kind, from, to, after } = filter;
  return and(
    eq(e.organisationId, scope.organisationId),
    personInScope(scope, e.userId),
    userId === undefined ? undefined : eq(e.userId, userId),
    courseId === undefined ? undefined : eq(e.courseId, courseId),
    kind === undefined ? undefined : eq(e.kind, kind),
    from === undefined ? undefined : sql`${e.happenedAt} >= ${from}::timestamptz`,
    to === undefined ? undefined : sql`${e.happenedAt} < ${to}::timestamptz`,
    // One row comparison, so the index reads straight from the cursor on.
    after === undefined
      ? undefined
      : sql`(${e.happenedAt}, ${e.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`,
    notDeleted,
  );
}

const pageRows = (tx: Transaction, filter: LearningLogFilter) =>
  tx
    .select({
      id: e.id,
      at: AT,
      kind: e.kind,
      person: { id: users.id, displayName: users.displayName, email: EMAIL },
      course: { id: courses.id, title: courses.title },
      lesson: { id: courseItems.id, title: courseItems.title },
    })
    .from(e)
    .innerJoin(users, and(eq(users.id, e.userId), eq(users.organisationId, e.organisationId)))
    .innerJoin(
      courses,
      and(eq(courses.id, e.courseId), eq(courses.organisationId, e.organisationId)),
    )
    .leftJoin(
      courseItems,
      and(eq(courseItems.id, e.itemId), eq(courseItems.organisationId, e.organisationId)),
    )
    .where(matching(filter))
    .orderBy(desc(e.happenedAt), desc(e.id))
    .limit(filter.limit + 1);

/**
 * One page of what people did in their courses, newest first. A deleted course is left out, as in
 * every report, and is back when the course is.
 */
export async function listLearningEvents(
  db: Database,
  filter: LearningLogFilter,
  options: { timeoutMs?: number } = {},
): Promise<LearningLogOutcome> {
  const timeoutMs = options.timeoutMs ?? LEARNING_LOG_TIMEOUT_MS;
  const read = await readInTime(db, timeoutMs, (tx) => pageRows(tx, filter));
  if (read === 'too_slow') {
    return { refused: 'too_broad' };
  }
  const events = read.found.slice(0, filter.limit);
  const last = events.at(-1);
  const next = read.found.length > filter.limit && last ? { at: last.at, id: last.id } : null;
  return { page: { events, next } };
}
