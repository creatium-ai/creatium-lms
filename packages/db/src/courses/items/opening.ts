import { sql, type SQL } from 'drizzle-orm';
import { timeText } from '../raw.js';
import { isForThem, type OpensFor } from './for-people.js';
import { type OpensWhen, waitsFor } from './opens-when.js';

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

const hasCome = (item: SQL, enrolment: SQL): SQL =>
  sql`coalesce(${opensAt(item, enrolment)} <= now(), true)`;

/**
 * Whether a lesson is open to a learner, and the only place that says so: its date has come, the
 * lessons it waits for are done, and it is for them. A closed one is still shown, so this goes with
 * `isShown` wherever a lesson is opened or read. The order of the course is asked at a launch.
 */
export const isOpen = (item: SQL = I, enrolment: SQL = E): SQL =>
  sql`(${hasCome(item, enrolment)} and ${waitsFor(item, enrolment)} is null
    and ${isForThem(item, enrolment)})`;

/** The moment the date of a lesson comes for a learner. Null once it has. */
export const closedUntil = (item: SQL = I, enrolment: SQL = E): SQL<string | null> =>
  sql<string | null>`case when not ${hasCome(item, enrolment)}
    then ${timeText(opensAt(item, enrolment))} end`;

/** When a lesson or a module opens: one of two dates or neither, and other lessons first. */
export interface Opening {
  /** At one moment for everyone. */
  opensAt: Date | null;
  /** This many days after the learner was enrolled. */
  opensAfterDays: number | null;
  /** What a learner does in the course before it. */
  opensWhen: OpensWhen | null;
  /** Whom it is for. Null: for everyone in the course. */
  opensFor: OpensFor | null;
}

export const NO_OPENING: Opening = {
  opensAt: null,
  opensAfterDays: null,
  opensWhen: null,
  opensFor: null,
};

/** What was sent, or what is there when nothing was. Only whom it is for is sent on its own. */
export const openingOf = (sent: Partial<Opening>, before: Partial<Opening> = {}): Opening => {
  const { opensAt, opensAfterDays, opensWhen } = sent;
  const isSent = [opensAt, opensAfterDays, opensWhen].some((one) => one !== undefined);
  const from = isSent ? sent : before;
  return {
    opensAt: from.opensAt ?? null,
    opensAfterDays: from.opensAfterDays ?? null,
    opensWhen: from.opensWhen ?? null,
    opensFor: (sent.opensFor === undefined ? before.opensFor : sent.opensFor) ?? null,
  };
};
