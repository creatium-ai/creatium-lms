import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseItems, courses, sessionDates, sessionSignUps } from '../../schema.js';
import { stillOpen } from '../access.js';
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
  places: number | null;
  leader: string | null;
}

export const VALUES = [
  'startsAt',
  'endsAt',
  'timeZone',
  'place',
  'link',
  'places',
  'leader',
] as const satisfies readonly (keyof SessionDateValues)[];

const plain = (value: Date | string | number | null) =>
  value instanceof Date ? value.getTime() : value;

/** Which of the given values differ. */
export const differing = <K extends keyof SessionDateValues>(
  one: SessionDateValues,
  other: SessionDateValues,
  among: readonly K[],
): K[] => among.filter((key) => plain(one[key]) !== plain(other[key]));

/** Still to come, by the clock of the database, and not canceled. */
export const isComing = (date: SQL = sql`d`): SQL =>
  sql`(${date}.canceled_at is null and ${date}.starts_at > now())`;

/** Who may still take a place. `e` and `u` are the enrolment and the person of the sign-up. */
export const mayAttend = sql`(e.removed_at is null and ${stillOpen()}
  and u.status <> 'deactivated' and u.scim_deleted_at is null)`;

export const countOf = (state: SignUpRow['state']) =>
  sql<number>`(select count(*)::int from session_sign_ups counted
    where counted.date_id = ${sessionDates.id} and counted.state = ${sql.raw(`'${state}'`)})`;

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
