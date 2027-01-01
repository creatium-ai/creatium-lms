import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courses,
  enrolments,
  pollAnswers,
  type PollJson,
  users,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { courseInScope, enrolledIn } from '../course-scope.js';
import { notDeleted } from '../not-deleted.js';
import { isAt, standingAttempt } from '../played.js';
import { countedInReports } from '../progress-counts.js';
import { countPoll, type PollCounts } from './results.js';

export interface PollReportRequest {
  scope: UnitScope;
  courseId: string;
  itemId: string;
  /** The most people to list. */
  limit: number;
}

export interface PollPersonRow {
  userId: string;
  displayName: string | null;
  email: string;
  optionIds: string[];
}

export interface PollReportRow {
  title: string;
  poll: PollJson;
  results: PollCounts;
  /** Null for a poll without names, for which nobody's answer is even read. */
  people: PollPersonRow[] | null;
}

async function findPoll(db: Database, { scope, courseId, itemId }: PollReportRequest) {
  const [found] = await db
    .select({
      id: courseItems.id,
      organisationId: courseItems.organisationId,
      title: courseItems.title,
      poll: courseItems.poll,
    })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(
      and(
        eq(courseItems.id, itemId),
        eq(courseItems.courseId, courseId),
        eq(courseItems.organisationId, scope.organisationId),
        isNull(courseItems.removedAt),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    );
  return found;
}

/** Who picked what, of the people the reader may see and every other list of the report counts. */
const peopleOf = (db: Database, { scope, itemId, limit }: PollReportRequest) =>
  db
    .select({
      userId: users.id,
      displayName: users.displayName,
      email: users.email,
      optionIds: pollAnswers.optionIds,
    })
    .from(pollAnswers)
    .innerJoin(attempts, eq(attempts.id, pollAnswers.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        isAt(itemId),
        standingAttempt(sql`${itemId}::uuid`),
        eq(pollAnswers.organisationId, scope.organisationId),
        countedInReports,
        enrolledIn(scope),
      ),
    )
    .orderBy(asc(sql`lower(coalesce(${users.displayName}, ${users.email}))`), asc(users.id))
    .limit(limit);

/** What came of a poll. Undefined when it is no poll of a course the reader may see. */
export const pollReport = (
  db: Database,
  request: PollReportRequest,
): Promise<PollReportRow | undefined> =>
  db.transaction(
    async (tx) => {
      const found = await findPoll(tx, request);
      if (!found?.poll) {
        return undefined;
      }
      const { poll, title } = found;
      return {
        title,
        poll,
        results: await countPoll(tx, found, poll),
        people: poll.withNames ? await peopleOf(tx, request) : null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
