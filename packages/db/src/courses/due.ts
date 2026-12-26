import { sql } from 'drizzle-orm';
import { enrolments } from '../schema.js';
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

/** The database clock decides, including when dates are read in bulk for reminders. */
export const dueHasPassed = sql`due.at < now()`;

/**
 * That due date, and whether it has passed. Late only by
 * the database's clock, while it is not completed and the person could still complete it. For a
 * read of `enrolments`; a removed one has none.
 */
export const dueOfEnrolment = sql<DueJson>`(
  select jsonb_build_object('at', ${timeText(sql`due.at`)}, 'overdue',
    ${dueHasPassed} and ${enrolments.completedAt} is null
      and exists (select 1 from courses dc join users du on du.organisation_id = dc.organisation_id
        where dc.id = ${enrolments.courseId} and dc.published
          and du.id = ${enrolments.userId} and du.status <> 'deactivated'))
  from (select ${dueAtOfEnrolment} as at) due
  where due.at is not null and ${enrolments.removedAt} is null)`;

/** Whether it is late, for sorting. For a read of `enrolments`. */
export const isLate = sql<boolean>`coalesce((${dueOfEnrolment} ->> 'overdue')::boolean, false)`;

/**
 * The soonest day a learning path of the person asks for the course. Null once it is completed: no
 * path, finished or not, waits for it any more. For a read of `enrolments`.
 */
export const pathDayOfEnrolment = sql<string | null>`case when ${enrolments.completedAt} is null
  then (select ${timeText(sql`min(l.due_at)`)}
    from learning_path_learners l
    join learning_path_courses pc on pc.path_id = l.path_id
    where l.user_id = ${enrolments.userId} and l.removed_at is null
      and pc.course_id = ${enrolments.courseId}) end`;

export const toDue = (due: DueJson): CourseDue =>
  due === null
    ? { dueAt: null, overdue: false }
    : { dueAt: new Date(due.at), overdue: due.overdue };
