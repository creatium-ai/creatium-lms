import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { FROM_OTHER_LMS } from '../lti/from-other-lms.js';
import { type Database } from '../sign-in.js';
import { circleOf, type Circle } from './circle.js';
import { existingRule } from './existing.js';
import { missingOf, type Missing } from './target.js';
import { type RuleOfCourse, type RuleRecord } from './types.js';

/** What saving the rule would do. `assigned`: this very audience has the course by a rule already. */
export interface RuleCounts {
  status: 'counted';
  people: number;
  alreadyEnrolled: number;
  assigned?: Pick<RuleRecord, 'due'>;
}
export type RuleDryRun = RuleCounts | { status: Missing } | Circle;

/** They came for one course, so nothing for the whole company and nothing that follows is theirs. */
const isOurOwn = (person: SQL): SQL => sql`exists (select 1 from users own
  where own.id = ${person} and own.source <> ${FROM_OTHER_LMS})`;

// The same people as the matching branch of the view "enrolment_rule_matches".
export function coveredBy({ organisationId, target }: Omit<RuleOfCourse, 'courseId'>): SQL {
  if (target.kind === 'group') {
    return sql`select m.user_id from group_members m where m.group_id = ${target.groupId}`;
  }
  if (target.kind === 'unit') {
    return sql`select m.user_id from org_unit_ancestors a
      join org_unit_members m on m.org_unit_id = a.descendant_id
      where a.ancestor_id = ${target.orgUnitId} and (${target.includeDescendants} or a.depth = 0)`;
  }
  if (target.kind === 'course' && target.enrolled) {
    return sql`select a.user_id from enrolments a
      where a.course_id = ${target.afterCourseId} and a.removed_at is null
        and ${isOurOwn(sql`a.user_id`)}`;
  }
  if (target.kind === 'course') {
    return sql`select a.user_id from enrolments a
      where a.course_id = ${target.afterCourseId} and a.completed_at is not null
        and (a.removed_at is null or a.completed_at <= a.removed_at)
        and ${isOurOwn(sql`a.user_id`)}`;
  }
  return sql`select u.id as user_id from users u where u.organisation_id = ${organisationId}
    and u.source <> ${FROM_OTHER_LMS}`;
}

/**
 * How many people the rule would cover now, and how many of them hold the course already. Reads
 * only, and takes no lock: people may move between this count and the saving of the rule.
 */
export async function dryRunEnrolmentRule(db: Database, rule: RuleOfCourse): Promise<RuleDryRun> {
  const missing = await missingOf(db, rule);
  if (missing) {
    return { status: missing };
  }
  const circle = await circleOf(db, rule);
  if (circle) {
    return circle;
  }
  const [counted] = await rowsOf<{ people: number; enrolled: number }>(
    db,
    sql`select count(*)::int as people, count(e.id)::int as enrolled
        from users u
        left join enrolments e
          on e.user_id = u.id and e.course_id = ${rule.courseId} and e.removed_at is null
        where u.organisation_id = ${rule.organisationId} and u.status <> 'deactivated'
          and u.id in (${coveredBy(rule)})`,
  );
  const { people, enrolled: alreadyEnrolled } = counted;
  const there = await existingRule(db, rule);
  const assigned = there ? { assigned: { due: there.due } } : {};
  return { status: 'counted', people, alreadyEnrolled, ...assigned };
}
