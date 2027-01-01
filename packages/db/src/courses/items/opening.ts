import { sql, type SQL } from 'drizzle-orm';
import { timeText } from '../raw.js';

/** Lesson `i` and its learner's enrolment `e` in a statement written by hand. */
const I = sql`i`;
const E = sql`e`;

// A learner who is not enrolled is an author looking at the course: they would start it now. Hours,
// as days would follow the clock of the database's own time zone.
const ownDate = (row: SQL, enrolment: SQL): SQL => sql`coalesce(${row}.opens_at,
  coalesce(${enrolment}.created_at, now()) + make_interval(hours => 24 * ${row}.opens_after_days))`;

/** When a lesson opens for a learner: the later of its own date and its module's. Null without any. */
export const opensAt = (
  item: SQL,
  enrolment: SQL,
): SQL => sql`greatest(${ownDate(item, enrolment)}, (
  select ${ownDate(sql`opening`, enrolment)} from course_modules opening
  where opening.id = ${item}.module_id))`;

/**
 * Whether the date of a lesson has come for a learner, and the only place that says so. A closed one
 * is still shown and still counts, so this goes with `isShown` wherever a lesson is opened or read.
 */
export const isOpen = (item: SQL = I, enrolment: SQL = E): SQL =>
  sql`coalesce(${opensAt(item, enrolment)} <= now(), true)`;

/** The moment a lesson opens for a learner. Null once it has. */
export const closedUntil = (item: SQL = I, enrolment: SQL = E): SQL<string | null> =>
  sql<string | null>`case when not ${isOpen(item, enrolment)}
    then ${timeText(opensAt(item, enrolment))} end`;

/** When a lesson or a module opens: one of the two, or neither. */
export interface Opening {
  /** At one moment for everyone. */
  opensAt: Date | null;
  /** This many days after the learner was enrolled. */
  opensAfterDays: number | null;
}

export const NO_OPENING: Opening = { opensAt: null, opensAfterDays: null };

/** What was sent, or what is there when nothing was. The two are sent together. */
export const openingOf = (sent: Partial<Opening>, before: Partial<Opening> = {}): Opening => {
  const from = sent.opensAt === undefined ? before : sent;
  return { opensAt: from.opensAt ?? null, opensAfterDays: from.opensAfterDays ?? null };
};
