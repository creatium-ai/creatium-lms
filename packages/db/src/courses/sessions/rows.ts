import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseItems, courses, sessionDates, type sessionSignUps } from '../../schema.js';
import { stillOpen } from '../access.js';
import { isOpen } from '../items/opening.js';
import { isShown } from '../items/shown.js';
import { notDeleted } from '../not-deleted.js';

export type SessionDateRow = typeof sessionDates.$inferSelect;
export type SignUpRow = typeof sessionSignUps.$inferSelect;
export type AttendanceMark = NonNullable<SignUpRow['mark']>;

/** What an author says of a date. */
export interface SessionDateValues {
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  place: string | null;
  link: string | null;
  /** Online, in the company's meeting room. Not said: as it was, and no for a new date. */
  inMeetingRoom?: boolean;
  places: number | null;
  leader: string | null;
}

export const VALUES = [
  'startsAt',
  'endsAt',
  'timeZone',
  'place',
  'link',
  'inMeetingRoom',
  'places',
  'leader',
] as const satisfies readonly (keyof SessionDateValues)[];

const plain = (value: Date | string | number | boolean | null | undefined) =>
  value instanceof Date ? value.getTime() : value;

/** Which of the given values differ. What `other` does not say is as it is in `one`. */
export const differing = <K extends keyof SessionDateValues>(
  one: SessionDateValues,
  other: SessionDateValues,
  among: readonly K[],
): K[] => among.filter((key) => other[key] !== undefined && plain(one[key]) !== plain(other[key]));

/** Still to come, by the clock of the database, and not canceled. */
export const isComing = (date: SQL = sql`d`): SQL =>
  sql`(${date}.canceled_at is null and ${date}.starts_at > now())`;

/** Whether learners see the lesson now. `i` and `c` are the lesson and its course. */
export const isShownLesson = sql`(c.published and c.deleted_at is null and ${isShown()})`;

/** Whether the learner of enrolment `e` can open it now: its date can be another for each of them. */
export const isOpenLesson = sql`(${isShownLesson} and ${isOpen()})`;

/**
 * Who may still take a place. `a`, `e` and `u` are the attempt, the enrolment and the person of the
 * sign-up. A renewal sets an attempt aside: a sign-up of the round before it stands for nobody.
 */
export const mayAttend = sql`(a.number > 0 and e.removed_at is null and ${stillOpen()}
  and u.status <> 'deactivated' and u.scim_deleted_at is null)`;

/**
 * Whether sign-up `s` on a date to come ends, with `a`, `e` and `u` as above. They can no longer
 * attend, they wait and the lesson is done, or the date they waited for has become theirs: that
 * sign-up is later than the one of the place they kept meanwhile.
 */
export const isOver = sql`(s.mark is null and (not ${mayAttend}
  or (s.state = 'waiting' and a.completed_at is not null)
  or exists (select 1 from session_sign_ups later
    join session_dates ahead on ahead.id = later.date_id
    where later.attempt_id = s.attempt_id and later.id <> s.id and later.state = 'going'
      and later.signed_up_at > s.signed_up_at and ${isComing(sql`ahead`)})))`;

// The name is written out: in a select from one table a column is put in without its table, and
// would be the sign-up's own id here.
export const countOf = (state: SignUpRow['state']) =>
  sql<number>`(select count(*)::int from session_sign_ups counted
    where counted.date_id = session_dates.id and counted.state = ${sql.raw(`'${state}'`)})`;

/** The dates of a lesson that is in a course of this company now, and its titles. */
export const ofLesson = (organisationId: string, courseId: string) =>
  and(
    eq(courseItems.organisationId, organisationId),
    eq(courseItems.courseId, courseId),
    eq(courseItems.kind, 'session'),
    isNull(courseItems.removedAt),
    notDeleted,
  );

export interface DateOf {
  organisationId: string;
  courseId: string;
  dateId: string;
}

/** A date with its lesson, held: whoever changes it, or who is on it, comes one after another. */
export async function holdDate(tx: Transaction, { organisationId, courseId, dateId }: DateOf) {
  const [found] = await tx
    .select({
      date: sessionDates,
      lesson: { id: courseItems.id, title: courseItems.title },
      coming: sql<boolean>`${isComing(sql`session_dates`)}`,
    })
    .from(sessionDates)
    .innerJoin(courseItems, eq(courseItems.id, sessionDates.itemId))
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(and(eq(sessionDates.id, dateId), ofLesson(organisationId, courseId)))
    .for('no key update', { of: sessionDates });
  return found as typeof found | undefined;
}
