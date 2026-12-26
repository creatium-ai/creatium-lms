import { and, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { dueOfEnrolment } from './due.js';
import { enrolledAtText, progressOf, type EnrolmentProgress } from './enrolment-page.js';
import { markedByName } from './mark-read.js';

const { attempts, courses, enrolments, users } = schema;

export interface LearnerProgress extends EnrolmentProgress {
  userId: string;
  displayName: string | null;
  /** Only for someone without a name. */
  email: string | null;
  /** Their account is, whatever they did in the course. */
  deactivated: boolean;
  /** False while only a rule or a learning path keeps them enrolled. */
  byHand: boolean;
  /** The due date given to this person alone. A rule can make `dueAt` earlier. */
  ownDueAt: Date | null;
  endsAt: Date | null;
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
const idsOf = (db: Database, { where, first = [], limit }: Chosen) =>
  db
    .select({ id: enrolments.id })
    .from(enrolments)
    .where(where)
    .orderBy(...first)
    .limit(limit)
    .as('page');

/** `currentAttempt`, looked up for one enrolment at a time and never by reading every attempt. */
const newestAttempt = (db: Database) =>
  db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.enrolmentId, enrolments.id), isNull(attempts.itemId)))
    .orderBy(desc(attempts.number))
    .limit(1)
    .as('newest');

/** Who the chosen enrolments are of, in which course and how far, in the order given. */
export function learnerRows(db: Database, chosen: Chosen, order: SQL[]) {
  const page = idsOf(db, chosen);
  const newest = newestAttempt(db);
  return db
    .select({
      enrolment: enrolments,
      course: { id: courses.id, title: courses.title },
      displayName: users.displayName,
      email: sql<string | null>`case when ${users.displayName} is null then ${users.email} end`,
      deactivated: sql<boolean>`${users.status} = 'deactivated'`,
      attempt: attempts,
      due: dueOfEnrolment,
      markedByName,
      at: enrolledAtText,
    })
    .from(page)
    .innerJoin(enrolments, eq(enrolments.id, page.id))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoinLateral(newest, sql`true`)
    .leftJoin(attempts, eq(attempts.id, newest.id))
    .orderBy(...order);
}

type LearnerRow = Awaited<ReturnType<typeof learnerRows>>[number];

export const toLearner = (row: LearnerRow): LearnerProgress => ({
  ...progressOf(row),
  userId: row.enrolment.userId,
  displayName: row.displayName,
  email: row.email,
  deactivated: row.deactivated,
  byHand: row.enrolment.byHand,
  ownDueAt: row.enrolment.dueAt,
  endsAt: row.enrolment.removedAt ? null : row.enrolment.endsAt,
});
