import { and, ne, sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { stillOpen } from './access.js';
import { enrolledIn } from './course-scope.js';
import { DAY_BY_RULE, PATH_DAYS, RULES } from './due.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { isRequired } from './items/shown.js';
import { notDeletedIn } from './not-deleted.js';
import { toPage, type Page } from './paging.js';
import { rowsOf, timeText } from './raw.js';

/** When someone may not finish in time. */
export interface RiskRules {
  daysAhead: number;
  quietDays: number;
  nearDays: number;
  littleShare: number;
}

export type Risk =
  | { kind: 'not_started' | 'inactive'; days: number }
  | { kind: 'little_done'; percent: number; daysLeft: number }
  | { kind: 'failed'; lessons: number };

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

export interface LearnerAtRisk {
  enrolmentId: string;
  userId: string;
  displayName: string | null;
  /** Only for someone without a name. */
  email: string | null;
  course: { id: string; title: string };
  dueAt: Date;
  reasons: Risk[];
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
 * or by a learning path. Passed days are here too, so that whoever is late already is left out.
 * One list, as in `soonestDuesOf`, which looks at every course of a person instead.
 */
function dueDays(asked: AtRiskRequest): SQL {
  const { organisationId } = asked.scope;
  const who = whoCanFinish(asked);
  const horizon = sql`now() + ${asked.rules.daysAhead}::int * ${A_DAY}`;
  return sql`
    select enrolments.id, enrolments.due_at from enrolments
    where ${who} and enrolments.by_hand and enrolments.due_at < ${horizon}
    union all
    select enrolments.id, ${DAY_BY_RULE} from ${RULES}
    join enrolments on enrolments.user_id = c.user_id and enrolments.course_id = r.course_id
    where r.organisation_id = ${organisationId} and ${who} and ${DAY_BY_RULE} < ${horizon}
    union all
    select enrolments.id, l.due_at from ${PATH_DAYS}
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

interface RiskRow {
  id: string;
  userId: string;
  displayName: string | null;
  email: string | null;
  courseId: string;
  title: string;
  dueAt: string;
  isStarted: boolean;
  isQuiet: boolean;
  quietDays: number;
  isBehind: boolean;
  percent: number;
  daysLeft: number;
  failed: number;
}

/** What the rules ask of each of them, read for the people with a day in reach and nobody else. */
const facts = (asked: AtRiskRequest): SQL => sql`
  with days as (${dueDays(asked)}),
  near as (select id, min(days.due_at) as due_at from days group by id having min(days.due_at) >= now())
  select near.id, near.due_at, enrolments.user_id, users.display_name, users.email,
    c.id as course_id, c.title, own.id is not null as is_started,
    floor(${daysIn(sql`now() - coalesce(own.last_activity_at, enrolments.created_at)`)})::int
      as quiet_days,
    ceil(${daysIn(sql`near.due_at - now()`)})::int as days_left,
    coalesce(own.progress, 0) as progress,
    (select count(*)::int from attempts a
      left join course_items i on i.id = a.item_id
      left join scorm_attempts run on run.attempt_id = a.id
      left join cmi5_registrations played on played.attempt_id = a.id
      where a.enrolment_id = near.id and a.number > 0 and a.completed_at is null
        and (i.id is null or ${isRequired()}) and ${HAS_FAILED}) as failed
  from near
  join enrolments on enrolments.id = near.id
  join users on users.id = enrolments.user_id and users.status <> 'deactivated'
  join courses c on c.id = enrolments.course_id and c.published and ${notDeletedIn('c')}
  left join lateral (
    select a.id, a.last_activity_at, a.progress from attempts a
    where a.enrolment_id = near.id and a.item_id is null and a.number > 0
    order by a.number desc limit 1) own on true`;

function statement(asked: AtRiskRequest): SQL {
  const { rules, after, limit } = asked;
  const beyond = after && sql`and (due_at, id) > (${after.at}::timestamptz, ${after.id}::uuid)`;
  return sql`
    with judged as (
      select *, quiet_days >= ${rules.quietDays}::int as is_quiet,
        days_left <= ${rules.nearDays}::int
          and progress < ${rules.littleShare}::double precision as is_behind
      from (${facts(asked)}) facts
    )
    select id::text as "id", user_id::text as "userId", display_name as "displayName",
      case when display_name is null then email end as "email",
      course_id::text as "courseId", title as "title", ${timeText(sql`due_at`)} as "dueAt",
      is_started as "isStarted", is_quiet as "isQuiet", quiet_days as "quietDays",
      is_behind as "isBehind", floor(progress * 100)::int as "percent", days_left as "daysLeft",
      failed as "failed"
    from judged
    where (is_quiet or is_behind or failed > 0) ${beyond ?? sql.empty()}
    order by due_at, id
    limit ${limit + 1}`;
}

function reasonsOf(row: RiskRow): Risk[] {
  const reasons: Risk[] = [];
  if (row.isQuiet) {
    reasons.push({ kind: row.isStarted ? 'inactive' : 'not_started', days: row.quietDays });
  }
  if (row.isBehind) {
    reasons.push({ kind: 'little_done', percent: row.percent, daysLeft: row.daysLeft });
  }
  if (row.failed > 0) {
    reasons.push({ kind: 'failed', lessons: row.failed });
  }
  return reasons;
}

const toLearner = (row: RiskRow): LearnerAtRisk => ({
  enrolmentId: row.id,
  userId: row.userId,
  displayName: row.displayName,
  email: row.email,
  course: { id: row.courseId, title: row.title },
  dueAt: new Date(row.dueAt),
  reasons: reasonsOf(row),
});

/**
 * Who may not finish a course in time, each with why, the soonest due date first. Worked out from
 * what is there each time it is read: nothing of it is kept, so nobody carries a mark.
 */
export async function listLearnersAtRisk(
  db: Database,
  asked: AtRiskRequest,
): Promise<Page<LearnerAtRisk, EnrolmentKey>> {
  const rows = await rowsOf<RiskRow>(db, statement(asked));
  const { items, next } = toPage(rows, asked.limit, ({ dueAt, id }) => ({ at: dueAt, id }));
  return { items: items.map(toLearner), next };
}
