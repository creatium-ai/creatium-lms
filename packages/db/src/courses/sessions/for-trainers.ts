import { and, asc, desc, eq, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courseModules,
  courses,
  enrolments,
  sessionDates,
  sessionSignUps,
  users,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { courseInScope, enrolledIn } from '../course-scope.js';
import { notDeleted } from '../not-deleted.js';
import { type Page, toPage } from '../paging.js';
import { countedInReports } from '../progress-counts.js';
import { timeText } from '../raw.js';
import { countOf, isComing, ofLesson, type SessionDateRow, type SignUpRow } from './rows.js';

/** How many dates that began are listed, of one lesson. */
const LAST_DATES = 50;

export interface CountedDate {
  date: SessionDateRow;
  /** Of everyone, also of those the scope does not cover. */
  going: number;
  waiting: number;
}
export interface SessionLessonRow {
  id: string;
  title: string;
  /** How many people are on dates to come, each once, with a place or waiting. */
  signedUp: number;
  coming: CountedDate[];
  past: CountedDate[];
}

const datesOf = (db: Database, itemId: string, which: SQL) =>
  db
    .select({ date: sessionDates, going: countOf('going'), waiting: countOf('waiting') })
    .from(sessionDates)
    .where(and(eq(sessionDates.itemId, itemId), which));

const isLater = sql`${sessionDates.startsAt} > now()`;

const comingDates = (db: Database, itemId: string) =>
  datesOf(db, itemId, isLater).orderBy(asc(sessionDates.startsAt), asc(sessionDates.id));

const pastDates = (db: Database, itemId: string) =>
  datesOf(db, itemId, sql`not ${isLater}`)
    .orderBy(desc(sessionDates.startsAt), desc(sessionDates.id))
    .limit(LAST_DATES);

const signedUp = sql<number>`(select count(distinct s.attempt_id)::int from session_sign_ups s
  join session_dates d on d.id = s.date_id
  where d.item_id = ${courseItems.id} and ${isComing()})`;

/** The classroom sessions a course has now, with their dates. Undefined for a course out of reach. */
export async function courseSessions(
  db: Database,
  { scope, courseId }: { scope: UnitScope; courseId: string },
): Promise<SessionLessonRow[] | undefined> {
  const { organisationId } = scope;
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, organisationId),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    );
  if (!(course as typeof course | undefined)) {
    return undefined;
  }
  const lessons = await db
    .select({ id: courseItems.id, title: courseItems.title, signedUp })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .where(ofLesson(organisationId, courseId))
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  return Promise.all(
    lessons.map(async (lesson) => ({
      ...lesson,
      coming: await comingDates(db, lesson.id),
      past: await pastDates(db, lesson.id),
    })),
  );
}

export interface OfDate {
  scope: UnitScope;
  courseId: string;
  dateId: string;
}

/** A trainer marks from an hour before the start, when people come in. */
const mayBeMarked = sql<boolean>`(${sessionDates.canceledAt} is null
  and ${sessionDates.startsAt} <= now() + interval '1 hour')`;

export interface PersonOnDate {
  signUp: SignUpRow;
  enrolmentId: string;
  learner: { id: string; name: string | null; email: string };
  /** The date has begun, and they have a place on it. */
  canMark: boolean;
  /** Of a round that a renewal set aside: a mark is a record of it, and completes nothing now. */
  past: boolean;
}

/**
 * Who is on a date, of the people who are in the course now and whose progress the scope covers.
 * Someone who is taken out, or moves to a team the reader does not cover, is not on the list.
 */
export const onDate = (
  db: Database,
  { scope, courseId, dateId }: OfDate,
  where?: SQL,
  key: SQL<string> = sql<string>`''`,
) =>
  db
    .select({
      signUp: sessionSignUps,
      enrolmentId: enrolments.id,
      learner: { id: users.id, name: users.displayName, email: users.email },
      canMark: sql<boolean>`(${mayBeMarked} and ${sessionSignUps.state} = 'going')`,
      past: sql<boolean>`${attempts.number} < 0`,
      key,
    })
    .from(sessionSignUps)
    .innerJoin(sessionDates, eq(sessionDates.id, sessionSignUps.dateId))
    .innerJoin(courseItems, eq(courseItems.id, sessionDates.itemId))
    .innerJoin(attempts, eq(attempts.id, sessionSignUps.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(
      and(
        eq(sessionSignUps.dateId, dateId),
        ofLesson(scope.organisationId, courseId),
        countedInReports,
        enrolledIn(scope),
        where,
      ),
    );

/** Those with a place come first. */
const LINE = sql`(${sessionSignUps.state} = 'waiting')`;

export interface LineKey {
  waits: boolean;
  at: string;
  id: string;
}

export async function listSessionPeople(
  db: Database,
  { after, limit, ...of }: OfDate & { after?: LineKey; limit: number },
): Promise<Page<PersonOnDate, LineKey>> {
  const later =
    after &&
    sql`(${LINE}, ${sessionSignUps.signedUpAt}, ${sessionSignUps.id})
      > (${after.waits}::boolean, ${after.at}::timestamptz, ${after.id}::uuid)`;
  const rows = await onDate(db, of, later, timeText(sql`${sessionSignUps.signedUpAt}`))
    .orderBy(LINE, asc(sessionSignUps.signedUpAt), asc(sessionSignUps.id))
    .limit(limit + 1);
  return toPage(rows, limit, ({ key, signUp }) => ({
    waits: signUp.state === 'waiting',
    at: key,
    id: signUp.id,
  }));
}

/** Who can be marked now: one person, or everyone with a place whom nobody has marked. */
export const toBeMarked = (signUpId: string | undefined): SQL | undefined =>
  signUpId === undefined
    ? and(eq(sessionSignUps.state, 'going'), isNull(sessionSignUps.mark))
    : eq(sessionSignUps.id, signUpId);

/** Another date of the same lesson where this person was present. */
export const presentElsewhere = (db: Database, { id, attemptId }: SignUpRow) =>
  db
    .select({ id: sessionSignUps.id })
    .from(sessionSignUps)
    .where(
      and(
        eq(sessionSignUps.attemptId, attemptId),
        eq(sessionSignUps.mark, 'present'),
        isNotNull(sessionSignUps.markedAt),
        sql`${sessionSignUps.id} <> ${id}`,
      ),
    )
    .orderBy(asc(sessionSignUps.markedAt))
    .limit(1);
