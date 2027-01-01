import { and, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { type PersonStatus } from '../people/types.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { dueOfEnrolment } from './due.js';
import { enrolledAtText, progressOf, type EnrolmentProgress } from './enrolment-page.js';
import { membershipEvents, removalReviewOf } from './removal-review.js';
import { markedByName } from './mark-read.js';
import { unopened } from './unopened.js';
import { timeOfAllRounds } from './played.js';
import { renewing } from './renewing.js';

const { attempts, courses, enrolments, users } = schema;

export interface LearnerProgress extends EnrolmentProgress {
  userId: string;
  displayName: string | null;
  /** Only for someone without a name. */
  email: string | null;
  /** Of their account, whatever they did in the course. */
  status: PersonStatus;
  /** False while only a rule or a learning path keeps them enrolled. */
  byHand: boolean;
  /** The due date given to this person alone. A rule can make `dueAt` earlier. */
  ownDueAt: Date | null;
  removalReview?: string;
}

/** Which enrolments to read. The first ones by `first`, or any where the limit is not reached. */
export interface Chosen {
  where: SQL | undefined;
  first?: SQL[];
  limit: number;
}

/**
 * The ids alone, before anything is looked up about them. In one step with the rest, Postgres
 * looks up everyone first when it has no figures about the table yet, such as right after many
 * people were added.
 */
const pageOf = (db: Database, { where, first = [], limit }: Chosen) =>
  db.$with('page').as(
    db
      .select({ id: enrolments.id })
      .from(enrolments)
      .where(where)
      .orderBy(...first)
      .limit(limit),
  );

/** `currentAttempt`, looked up for one enrolment at a time and never by reading every attempt. */
const newestAttempt = (db: Database) =>
  db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.enrolmentId, enrolments.id), isNull(attempts.itemId)))
    .orderBy(desc(attempts.number))
    .limit(1)
    .as('newest');

/** Batch the audit count of the displayed page in the same statement as the roster. */
const reviewsOf = (
  db: Database,
  page: ReturnType<typeof pageOf>,
  reviewFor?: { organisationId: string; courseId: string },
) =>
  db
    .select({ id: enrolments.id, count: sql<string>`count(*)`.as('membership_events') })
    .from(page)
    .innerJoin(enrolments, eq(enrolments.id, page.id))
    .innerJoin(
      schema.auditEvents,
      reviewFor ? membershipEvents(reviewFor, enrolments.userId) : sql`false`,
    )
    .groupBy(enrolments.id)
    .as('reviews');

/** Who the chosen enrolments are of, in which course and how far, in the order given. */
export function learnerRows(
  db: Database,
  chosen: Chosen,
  order: SQL[],
  reviewFor?: { organisationId: string; courseId: string },
) {
  const page = pageOf(db, chosen);
  const reviews = reviewsOf(db, page, reviewFor);
  const newest = newestAttempt(db);
  const rows = db
    .with(page)
    .select({
      review: reviewFor ? removalReviewOf(enrolments.id, reviews.count) : sql<null>`null`,
      enrolment: enrolments,
      course: { id: courses.id, title: courses.title },
      displayName: users.displayName,
      email: sql<string | null>`case when ${users.displayName} is null then ${users.email} end`,
      status: users.status,
      attempt: attempts,
      unopened,
      due: dueOfEnrolment,
      markedByName,
      renewing,
      timeSpentSeconds: timeOfAllRounds,
      at: enrolledAtText,
    })
    .from(page)
    .innerJoin(enrolments, eq(enrolments.id, page.id))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoinLateral(newest, sql`true`)
    .leftJoin(attempts, eq(attempts.id, newest.id))
    .orderBy(...order);
  return reviewFor ? rows.leftJoin(reviews, eq(reviews.id, enrolments.id)) : rows;
}

export type LearnerRow = Awaited<ReturnType<typeof learnerRows>>[number];

export const toLearner = (row: LearnerRow): LearnerProgress => ({
  ...progressOf(row),
  userId: row.enrolment.userId,
  displayName: row.displayName,
  email: row.email,
  status: row.status,
  byHand: row.enrolment.byHand,
  ownDueAt: row.enrolment.dueAt,
  ...(row.review === null ? {} : { removalReview: row.review }),
});
