import { and, asc, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courses,
  enrolments,
  handInFiles,
  handIns,
  users,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { courseInScope, enrolledIn } from '../course-scope.js';
import { type EnrolmentKey } from '../enrolment-page.js';
import { notDeleted } from '../not-deleted.js';
import { type Page, toPage } from '../paging.js';
import { itemOfAttempt } from '../played.js';
import { countedInReports } from '../progress-counts.js';
import { timeText } from '../raw.js';
import { type HandInFileBytes, type WithFiles, withFiles } from './file-list.js';
import { type HandInRow, ofEarlierRound, versionsOf } from './rows.js';

export interface OfCourse {
  scope: UnitScope;
  courseId: string;
}

export interface HandInsRequest extends OfCourse {
  show: 'waiting' | 'reviewed';
  after?: EnrolmentKey;
  limit: number;
}

const whose = {
  handIn: handIns,
  learner: { id: users.id, name: users.displayName, email: users.email },
  lesson: { id: courseItems.id, title: courseItems.title },
  earlierRound: ofEarlierRound,
  asked: sql<number | null>`(${courseItems.peerReview} ->> 'reviews')::int`,
  got: sql<number>`(select count(*)::int from peer_reviews p join hand_ins h on h.id = p.hand_in_id
    where h.attempt_id = ${handIns.attemptId} and p.sent_at is not null and p.taken_away_at is null)`,
};

export interface HandInOf {
  handIn: HandInRow;
  learner: { id: string; name: string | null; email: string };
  lesson: { id: string; title: string };
  /** From before the learner began to renew their certificate. */
  earlierRound: boolean;
  /** How many reviews of learners it gets, or null where a trainer reviews. And how many it has. */
  asked: number | null;
  got: number;
}

/**
 * The hand-ins a reader may see: of people who are in the course now and whose progress the scope
 * covers, for the lessons the course has now, hidden ones and earlier rounds included. Someone who
 * is taken out, or moves to a team the reader does not cover, takes their work along.
 */
export const mayBeSeen = ({ scope, courseId }: OfCourse): SQL | undefined =>
  and(
    eq(handIns.organisationId, scope.organisationId),
    eq(enrolments.organisationId, scope.organisationId),
    eq(enrolments.courseId, courseId),
    countedInReports,
    enrolledIn(scope),
    isNull(courseItems.removedAt),
    notDeleted,
  );

const seen = (db: Database, of: OfCourse, where: SQL | undefined, key: SQL<string>) =>
  db
    .select({ ...whose, key })
    .from(handIns)
    .innerJoin(attempts, eq(attempts.id, handIns.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseItems, itemOfAttempt)
    .where(and(mayBeSeen(of), where));

export const isNewest: SQL = sql`${handIns.number} = (
  select max(n.number) from hand_ins n where n.attempt_id = ${handIns.attemptId})`;

/** Those that wait: the oldest first. The reviewed ones: the newest review first. */
const ORDERS = {
  waiting: {
    at: sql`${handIns.handedInAt}`,
    by: asc,
    beyond: sql.raw('>'),
    is: and(isNull(handIns.decision), isNull(handIns.peersDoneAt)),
  },
  // By a trainer, or by as many learners as it takes.
  reviewed: {
    at: sql`coalesce(${handIns.reviewedAt}, ${handIns.peersDoneAt})`,
    by: desc,
    beyond: sql.raw('<'),
    is: or(isNotNull(handIns.decision), isNotNull(handIns.peersDoneAt)),
  },
} as const;

/** One page of the newest version of each person's work, in each round. */
export async function listHandIns(
  db: Database,
  { show, after, limit, ...of }: HandInsRequest,
): Promise<Page<HandInOf, EnrolmentKey>> {
  const { at, by, beyond, is } = ORDERS[show];
  const later =
    after && sql`(${at}, ${handIns.id}) ${beyond} (${after.at}::timestamptz, ${after.id}::uuid)`;
  const rows = await seen(db, of, and(isNewest, is, later), timeText(at))
    .orderBy(by(at), by(handIns.id))
    .limit(limit + 1);
  return toPage(rows, limit, ({ key, handIn }) => ({ at: key, id: handIn.id }));
}

/** How many assignments a course has. Undefined for a course the reader may not know of. */
export async function countAssignments(
  db: Database,
  { scope, courseId }: OfCourse,
): Promise<number | undefined> {
  const [found] = await db
    .select({
      count: db.$count(
        courseItems,
        and(
          eq(courseItems.courseId, courses.id),
          eq(courseItems.kind, 'assignment'),
          isNull(courseItems.removedAt),
          notDeleted,
        ),
      ),
    })
    .from(courses)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    );
  return found?.count;
}

export interface HandInToReview extends HandInOf {
  instructions: string;
  versions: WithFiles<HandInRow>[];
}

/** One hand-in with every version of the same work, in its round. Undefined for one the reader may not see. */
export async function findHandIn(
  db: Database,
  of: OfCourse & { handInId: string },
): Promise<HandInToReview | undefined> {
  const [found] = await seen(db, of, eq(handIns.id, of.handInId), sql<string>`''`);
  if (!found) {
    return undefined;
  }
  const [item] = await db
    .select({ instructions: courseItems.instructions })
    .from(courseItems)
    .where(eq(courseItems.id, found.lesson.id));
  // A file that was not handed in is not for them.
  const { versions } = await withFiles(db, found.handIn, await versionsOf(db, found.handIn));
  return { ...found, instructions: item.instructions ?? '', versions };
}

/** A file of someone's work, for those who may see that work right now. */
export async function readHandInFile(
  db: Database,
  { handInId, fileId, ...of }: OfCourse & { handInId: string; fileId: string },
): Promise<HandInFileBytes | undefined> {
  const { name, contentType, bytes } = handInFiles;
  const [file] = await db
    .select({ name, contentType, bytes })
    .from(handInFiles)
    .innerJoin(handIns, eq(handIns.id, handInFiles.handInId))
    .innerJoin(attempts, eq(attempts.id, handIns.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseItems, itemOfAttempt)
    .where(and(mayBeSeen(of), eq(handIns.id, handInId), eq(handInFiles.id, fileId)));
  return file;
}
