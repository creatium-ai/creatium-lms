import { sql, type SQL } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { facts, type AtRiskRequest } from './at-risk-facts.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { toPage, type Page } from './paging.js';
import { rowsOf, timeText } from './raw.js';

export type { AtRiskRequest, RiskRules } from './at-risk-facts.js';

export type Risk =
  | { kind: 'late_for_path' }
  | { kind: 'not_started' | 'inactive'; days: number }
  | { kind: 'little_done'; percent: number; daysLeft: number }
  | { kind: 'failed'; lessons: number };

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

interface RiskRow {
  id: string;
  userId: string;
  displayName: string | null;
  email: string | null;
  courseId: string;
  title: string;
  dueAt: string;
  isPathLate: boolean;
  isStarted: boolean;
  isQuiet: boolean;
  quietDays: number;
  isBehind: boolean;
  percent: number;
  daysLeft: number;
  failed: number;
}

function statement(asked: AtRiskRequest): SQL {
  const { rules, after, limit } = asked;
  const beyond = after && sql`and (due_at, id) > (${after.at}::timestamptz, ${after.id}::uuid)`;
  return sql`
    with judged as (
      select *, quiet_days >= ${rules.quietDays}::int as is_quiet,
        not is_path_late and days_left <= ${rules.nearDays}::int
          and progress < ${rules.littleShare}::double precision as is_behind
      from (${facts(asked)}) facts
    )
    select id::text as "id", user_id::text as "userId", display_name as "displayName",
      case when display_name is null then email end as "email",
      course_id::text as "courseId", title as "title", ${timeText(sql`due_at`)} as "dueAt",
      is_path_late as "isPathLate", is_started as "isStarted",
      is_quiet as "isQuiet", quiet_days as "quietDays",
      is_behind as "isBehind", floor(progress * 100)::int as "percent", days_left as "daysLeft",
      failed as "failed"
    from judged
    where (is_path_late or is_quiet or is_behind or failed > 0) ${beyond ?? sql.empty()}
    order by due_at, id
    limit ${limit + 1}`;
}

function reasonsOf(row: RiskRow): Risk[] {
  const reasons: Risk[] = row.isPathLate ? [{ kind: 'late_for_path' }] : [];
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
