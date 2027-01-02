import { and, ne, sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { type UnitScope } from '../unit-scope.js';
import { stillOpen } from './access.js';
import { enrolledIn } from './course-scope.js';
import { DAY_BY_RULE, PATH_DAYS, RULES } from './due.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { onlyKeeps } from './given-by-list.js';
import { isOpen, opensAt } from './items/opening.js';
import { markedLesson } from './items/marked.js';
import { isRequired } from './items/shown.js';
import { notDeletedIn } from './not-deleted.js';

/** When someone may not finish in time. */
export interface RiskRules {
  daysAhead: number;
  quietDays: number;
  nearDays: number;
  littleShare: number;
}

export interface AtRiskRequest {
  scope: UnitScope;
  /** Only the people of this unit and the units below it. */
  unitId?: string;
  rules: RiskRules;
  /** Who asks. They are left out: nobody reads here that they themselves are behind. */
  readerId: string;
  after?: EnrolmentKey;
  limit: number;
}

const A_DAY = sql`interval '24 hours'`;
const daysIn = (time: SQL): SQL => sql`extract(epoch from ${time}) / 86400`;

/** Everyone asked about who can still finish: not done, not taken off, and access has not ended. */
const whoCanFinish = ({ scope, unitId, readerId }: AtRiskRequest): SQL | undefined =>
  and(
    sql`enrolments.organisation_id = ${scope.organisationId} and enrolments.removed_at is null
      and enrolments.completed_at is null and ${stillOpen(sql`enrolments`)}`,
    ne(enrolments.userId, readerId),
    enrolledIn(scope, unitId),
  );

/**
 * Each day up to `daysAhead` from now by which one of them has to finish: given by hand, by a rule
 * or by a learning path. Passed days are here too, to tell who is late already.
 * One list, as in `soonestDuesOf`, which looks at every course of a person instead.
 */
function dueDays(asked: AtRiskRequest): SQL {
  const { organisationId } = asked.scope;
  const who = whoCanFinish(asked);
  const horizon = sql`now() + ${asked.rules.daysAhead}::int * ${A_DAY}`;
  return sql`
    select enrolments.id, enrolments.due_at, false as by_path from enrolments
    where ${who} and enrolments.by_hand and enrolments.due_at < ${horizon}
    union all
    select enrolments.id, ${DAY_BY_RULE}, false from ${RULES}
    join enrolments on enrolments.user_id = c.user_id and enrolments.course_id = r.course_id
    where r.organisation_id = ${organisationId} and ${who} and ${DAY_BY_RULE} < ${horizon}
    union all
    select enrolments.id, l.due_at, true from ${PATH_DAYS}
    join enrolments on enrolments.user_id = l.user_id and enrolments.course_id = pc.course_id
    where l.organisation_id = ${organisationId} and ${who} and l.due_at < ${horizon}`;
}

const isSaid = (what: string): SQL =>
  sql`json_typeof(played.record -> 'aus' -> 0 -> ${sql.raw(`'${what}'`)}) is not distinct from 'object'`;

/** Attempt `a` at lesson `i`, or at course `c` itself, has failed as its content says now. */
const HAS_FAILED = sql`case coalesce(i.kind, c.kind)
  when 'scorm' then run.success = 'failed'
  when 'cmi5' then ${isSaid('failed')} and not ${isSaid('passed')} and not ${isSaid('waived')}
  else false end`;

/**
 * When they last got the course: a row that comes back keeps the day it was first made. By hand that
 * is in the log alone; a rule and a learning path have it with the person. A record that only keeps
 * what a list gave is not one of them.
 */
const LAST_GIVEN = sql`greatest(enrolments.created_at,
  (select max(c.since) from ${RULES}
    where c.user_id = enrolments.user_id and r.course_id = enrolments.course_id),
  (select max(v.since) from learning_path_coverage v
    join learning_path_assignments g on g.id = v.assignment_id
    join learning_path_courses pc on pc.path_id = g.path_id
    where v.user_id = enrolments.user_id and v.ended_at is null
      and pc.course_id = enrolments.course_id),
  (select max(ev.created_at) from audit_events ev
    where ev.organisation_id = enrolments.organisation_id and ev.target_type = 'person'
      and ev.target_id = enrolments.user_id and ev.action = 'enrolment.added'
      and ev.details ->> 'courseId' = enrolments.course_id::text and not ${onlyKeeps(sql`ev`)}))`;

const HERE = sql`enrolments`;
const LESSON = sql`i`;

// By themselves in attempt `a`, or marked as completed for them.
const IS_DONE = sql`(a.completed_at is not null or ${markedLesson(sql`enrolments.id`, sql`i.id`)})`;

/**
 * The lessons they have to finish, by whether the day of each has come: nobody is behind with one
 * they cannot open. `opened` is since when there is something to do.
 */
const WORK = sql`
  select count(*) filter (where not lesson.open) as closed,
    count(*) filter (where lesson.open) as open,
    count(*) filter (where lesson.open and not lesson.done) as to_do,
    sum(lesson.share) filter (where lesson.open) as shares,
    min(lesson.since) filter (where lesson.open and not lesson.done) as opened
  from (
    select ${isOpen(LESSON, HERE)} as open, ${IS_DONE} as done,
      coalesce(${opensAt(LESSON, HERE)}, enrolments.created_at) as since,
      case when ${IS_DONE} then 1 else coalesce(a.progress, 0) end as share
    from course_items i
    left join attempts a on a.enrolment_id = enrolments.id and a.item_id = i.id and a.number > 0
    where i.course_id = enrolments.course_id and ${isRequired(LESSON)}) lesson`;

const FAILED_LESSONS = sql`
  select count(*)::int from attempts a
  left join course_items i on i.id = a.item_id
  left join scorm_attempts run on run.attempt_id = a.id
  left join cmi5_registrations played on played.attempt_id = a.id
  where a.enrolment_id = near.id and a.number > 0 and a.completed_at is null
    and (i.id is null or (${isRequired(LESSON)} and ${isOpen(LESSON, HERE)}
      and not ${markedLesson(sql`near.id`, sql`i.id`)})) and ${HAS_FAILED}`;

/**
 * What the rules ask of each of them, read for the people with a day in reach and nobody else.
 * Whoever is late for the course itself is under Overdue, which does not know of learning paths: so
 * who is late for one of those stays here.
 */
export const facts = (asked: AtRiskRequest): SQL => sql`
  with days as (${dueDays(asked)}),
  near as (select id, min(days.due_at) as due_at from days group by id
    having not coalesce(bool_or(days.due_at < now() and not days.by_path), false))
  select near.id, near.due_at, enrolments.user_id, users.display_name, users.email,
    c.id as course_id, c.title, own.id is not null as is_started,
    near.due_at < now() as is_path_late,
    case when work.closed = 0 or work.to_do > 0 then
      floor(${daysIn(sql`now() - greatest(own.last_activity_at, ${LAST_GIVEN}, work.opened)`)})::int
      end as quiet_days,
    ceil(${daysIn(sql`near.due_at - now()`)})::int as days_left,
    case when work.closed = 0 then coalesce(own.progress, 0)
      when work.to_do > 0 then work.shares / work.open end as progress,
    (${FAILED_LESSONS}) as failed
  from near
  join enrolments on enrolments.id = near.id
  join users on users.id = enrolments.user_id and users.status <> 'deactivated'
  join courses c on c.id = enrolments.course_id and c.published and ${notDeletedIn('c')}
  cross join lateral (${WORK}) work
  left join lateral (
    select a.id, a.last_activity_at, a.progress from attempts a
    where a.enrolment_id = near.id and a.item_id is null and a.number > 0
    order by a.number desc limit 1) own on true`;
