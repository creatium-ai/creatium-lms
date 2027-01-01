import { sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { stillOpen } from './access.js';
import { notDeletedIn } from './not-deleted.js';
import { timeText } from './raw.js';

/** By when a person has to complete a course, and whether that has passed. */
export interface CourseDue {
  dueAt: Date | null;
  overdue: boolean;
}

/** As the database answers it. Null without a due date. */
export type DueJson = { at: string; overdue: boolean } | null;

/** Each rule that gives somebody a course now. */
export const RULES = sql`enrolment_rule_coverage c
  join enrolment_rules r on r.id = c.rule_id and c.ended_at is null`;

// A rule's fixed date that had passed when the rule began to cover the person is no due date.
export const DAY_BY_RULE = sql`case when r.due_at >= c.since then r.due_at
  else c.since + r.due_days * interval '24 hours' end`;

const BY_RULES = sql`(select min(${DAY_BY_RULE}) from ${RULES}
  where c.user_id = ${enrolments.userId} and r.course_id = ${enrolments.courseId})`;

const BY_HAND = sql`case when ${enrolments.byHand} then ${enrolments.dueAt} end`;

/**
 * The earliest due date of what gives the person the course: by hand and each rule. For a read of
 * `enrolments` that stand: for a removed one it still says a day.
 */
export const dueAtOfEnrolment = sql`least(${BY_HAND}, ${BY_RULES})`;

/**
 * Whether a group, team or finished course still makes it due earlier once `dueAt` is the person's
 * own date, or makes it due at all when that is none. For a read of `enrolments`.
 */
export const dueEarlierByRules = (dueAt: Date | null): SQL<boolean> =>
  dueAt === null
    ? sql<boolean>`${BY_RULES} is not null`
    : sql<boolean>`coalesce(${BY_RULES} < ${dueAt.toISOString()}::timestamptz, false)`;

/**
 * That due date, and whether it has passed. Late only by
 * the database's clock, while it is not completed and the person could still complete it. For a
 * read of `enrolments`; a removed one has none.
 */
const dueOfEnrolmentAt = (clock: SQL): SQL<DueJson> => sql<DueJson>`(
  select jsonb_build_object('at', ${timeText(sql`due.at`)}, 'overdue',
    due.at < ${clock} and ${enrolments.completedAt} is null
      and exists (select 1 from courses dc join users du on du.organisation_id = dc.organisation_id
        where dc.id = ${enrolments.courseId} and dc.published
          and du.id = ${enrolments.userId} and du.status <> 'deactivated'))
  from (select ${dueAtOfEnrolment} as at) due
  where due.at is not null and ${enrolments.removedAt} is null)`;

export const dueOfEnrolment = dueOfEnrolmentAt(sql`now()`);

/** Whether it is late for sorting at the clock of a page. For a read of `enrolments`. */
export const isLateAt = (clock: SQL): SQL<boolean> =>
  sql<boolean>`coalesce((${dueOfEnrolmentAt(clock)} ->> 'overdue')::boolean, false)`;

export const isLate = isLateAt(sql`now()`);

/** Each course of each learning path, with the day by which the person has to complete the path. */
export const PATH_DAYS = sql`learning_path_learners l
  join learning_path_courses pc on pc.path_id = l.path_id and l.removed_at is null`;

const BY_PATHS = sql`(select min(l.due_at) from ${PATH_DAYS}
  where l.user_id = ${enrolments.userId} and pc.course_id = ${enrolments.courseId})`;

/**
 * The soonest day a learning path of the person asks for the course. Null once it is completed: no
 * path, finished or not, waits for it any more. For a read of `enrolments`.
 */
export const pathDayOfEnrolment = sql<string | null>`case when ${enrolments.completedAt} is null
  then ${timeText(BY_PATHS)} end`;

const A_DAY = sql`least(day.own, day.by_path)`;

/**
 * The soonest day that still counts, of the course itself or of a learning path. When none does it
 * is the soonest of all, as the course's page shows it. Null for a course that only a path gives a
 * day.
 */
const soonest = (isOver: (day: SQL) => SQL): SQL =>
  sql`case when min(day.own) is not null
    then coalesce(min(${A_DAY}) filter (where not ${isOver(A_DAY)}), min(${A_DAY})) end`;

type People = readonly string[] | SQL;
const isOneOf = (organisationId: string, userIds: People, row: SQL): SQL =>
  sql`${row}.organisation_id = ${organisationId}
    and ${row}.user_id = any (${Array.isArray(userIds) ? sql.param(userIds) : userIds}::uuid[])`;

/**
 * That day of every enrolment some people of a company can still work on: it stands, is open and
 * not completed, and its course is published. Managers use `earliest`, even for a path alone.
 * With `isOver`, `at` is the date for learner reminders, ignoring expired days. All days are
 * put in one list and grouped, never joined or asked for each enrolment: right after many people got
 * a rule or a path, Postgres has no statistics of it yet, and can plan a join that compares all with
 * all.
 */
export const soonestDuesOf = (
  organisationId: string,
  userIds: People,
  isOver?: (day: SQL) => SQL,
): SQL => sql`(
  select (array_agg(day.id) filter (where day.id is not null))[1] as id, day.user_id, day.course_id,
    min(${A_DAY}) as earliest ${isOver ? sql`, ${soonest(isOver)} as at` : sql.empty()}
  from (
    select enrolments.id, enrolments.user_id, enrolments.course_id,
      ${BY_HAND} as own, null::timestamptz as by_path
    from enrolments
    where ${isOneOf(organisationId, userIds, sql`enrolments`)}
      and enrolments.removed_at is null and enrolments.completed_at is null
      and ${stillOpen(sql`enrolments`)}
      and (select c.published from courses c where c.id = enrolments.course_id and ${notDeletedIn('c')})
    union all
    select null, c.user_id, r.course_id, ${DAY_BY_RULE}, null
    from ${RULES} where ${isOneOf(organisationId, userIds, sql`c`)}
    union all
    select null, l.user_id, pc.course_id, null, l.due_at
    from ${PATH_DAYS} where ${isOneOf(organisationId, userIds, sql`l`)}) day
  group by day.user_id, day.course_id
  having count(day.id) > 0)`;

export const toDue = (due: DueJson): CourseDue =>
  due === null
    ? { dueAt: null, overdue: false }
    : { dueAt: new Date(due.at), overdue: due.overdue };
