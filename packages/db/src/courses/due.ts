import { sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { stillOpen } from './access.js';
import { timeText } from './raw.js';

/** By when a person has to complete a course, and whether that has passed. */
export interface CourseDue {
  dueAt: Date | null;
  overdue: boolean;
}

/** As the database answers it. Null without a due date. */
export type DueJson = { at: string; overdue: boolean } | null;

// A rule's fixed date that had passed when the rule began to cover the person is no due date.
const BY_RULES = sql`(select min(case when r.due_at >= c.since then r.due_at
    else c.since + r.due_days * interval '24 hours' end)
  from enrolment_rule_coverage c
  join enrolment_rules r on r.id = c.rule_id
  where c.user_id = ${enrolments.userId} and c.ended_at is null
    and r.course_id = ${enrolments.courseId})`;

/**
 * The earliest due date of what gives the person the course: by hand and each rule. For a read of
 * `enrolments` that stand: for a removed one it still says a day.
 */
export const dueAtOfEnrolment = sql`least(
  case when ${enrolments.byHand} then ${enrolments.dueAt} end, ${BY_RULES})`;

/**
 * That due date, and whether it has passed. Late only by
 * the database's clock, while it is not completed and the person could still complete it. For a
 * read of `enrolments`; a removed one has none.
 */
export const dueOfEnrolment = sql<DueJson>`(
  select jsonb_build_object('at', ${timeText(sql`due.at`)}, 'overdue',
    due.at < now() and ${enrolments.completedAt} is null
      and exists (select 1 from courses dc join users du on du.organisation_id = dc.organisation_id
        where dc.id = ${enrolments.courseId} and dc.published
          and du.id = ${enrolments.userId} and du.status <> 'deactivated'))
  from (select ${dueAtOfEnrolment} as at) due
  where due.at is not null and ${enrolments.removedAt} is null)`;

/** Whether it is late, for sorting. For a read of `enrolments`. */
export const isLate = sql<boolean>`coalesce((${dueOfEnrolment} ->> 'overdue')::boolean, false)`;

/** Each course of each learning path, with the day by which the person has to complete the path. */
const PATH_DAYS = sql`learning_path_learners l
  join learning_path_courses pc on pc.path_id = l.path_id and l.removed_at is null`;

const BY_PATHS = sql`(select min(l.due_at) from ${PATH_DAYS}
  where l.user_id = ${enrolments.userId} and pc.course_id = ${enrolments.courseId})`;

/**
 * The soonest day a learning path of the person asks for the course. Null once it is completed: no
 * path, finished or not, waits for it any more. For a read of `enrolments`.
 */
export const pathDayOfEnrolment = sql<string | null>`case when ${enrolments.completedAt} is null
  then ${timeText(BY_PATHS)} end`;

/**
 * The day the course's own page shows, for a course with a due date of its own: that one, or the day
 * of a learning path when it is sooner. Null for a course that only a path gives a day.
 */
const soonest = (own: SQL, byPaths: SQL): SQL =>
  sql`case when ${own} is not null then least(${own}, ${byPaths}) end`;

/**
 * That day of one enrolment. For a read of `enrolments` that stand and are not completed.
 * `offset 0` keeps Postgres from working out the own due date twice.
 */
export const soonestDueOfEnrolment = sql`(select ${soonest(sql`own.at`, BY_PATHS)}
  from (select ${dueAtOfEnrolment} as at offset 0) own)`;

/**
 * That day of every enrolment of a company that somebody can still work on: it stands, is open and
 * not completed, and its course is published.
 * The learning paths are read once for all: asking for each enrolment takes minutes in a large
 * company while Postgres has no statistics of a new path.
 */
export const soonestDuesOf = (organisationId: string): SQL => sql`(
  select own.id, own.user_id, own.course_id, ${soonest(sql`own.at`, sql`by_paths.at`)} as at
  from (
    select enrolments.id, enrolments.user_id, enrolments.course_id, ${dueAtOfEnrolment} as at
    from enrolments
    where enrolments.organisation_id = ${organisationId}
      and enrolments.removed_at is null and enrolments.completed_at is null
      and ${stillOpen(sql`enrolments`)}
      and enrolments.course_id in
        (select c.id from courses c where c.organisation_id = ${organisationId} and c.published)
    offset 0) own
  left join (
    select l.user_id, pc.course_id, min(l.due_at) as at from ${PATH_DAYS}
    where l.organisation_id = ${organisationId} and l.due_at is not null
    group by l.user_id, pc.course_id) by_paths
  on by_paths.user_id = own.user_id and by_paths.course_id = own.course_id)`;

export const toDue = (due: DueJson): CourseDue =>
  due === null
    ? { dueAt: null, overdue: false }
    : { dueAt: new Date(due.at), overdue: due.overdue };
