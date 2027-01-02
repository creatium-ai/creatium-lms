import { sql } from 'drizzle-orm';
import { rowsOf } from '../../../courses/raw.js';
import {
  COMPLETE,
  OVERDUE,
  personInScope,
  PROGRESS,
  STANDING,
} from '../../../learning-paths/standing.js';
import { type PathCounts } from '../../../learning-paths/index.js';
import { type LearningOfPerson } from '../../../people/index.js';
import { type Database } from '../../../sign-in.js';
import { type UnitScope } from '../../../unit-scope.js';

type Standing = Omit<LearningOfPerson, 'lastActiveAt'>;

/** How far each person is, with "opened" asked as a test of existence, as it was before. */
export async function learningBefore(
  db: Database,
  org: string,
  userIds: readonly string[],
): Promise<Map<string, Standing>> {
  const rows = await rowsOf<Standing & { userId: string }>(
    db,
    sql`select e.user_id::text as "userId", count(*)::int as "given",
        count(e.completed_at)::int as "done",
        (count(*) filter (where e.completed_at is null and exists (
          select 1 from attempts a where a.enrolment_id = e.id and a.item_id is null)))::int
          as "inProgress"
      from enrolments e join courses c on c.id = e.course_id
      where e.organisation_id = ${org} and e.removed_at is null and c.published
        and e.user_id = any(${sql.param(`{${userIds.join(',')}}`)}::uuid[])
      group by e.user_id`,
  );
  return new Map(rows.map(({ userId, ...standing }) => [userId, standing]));
}

/** The counts of a path with its progress worked out once for each learner, as it was before. */
export async function pathCountsBefore(
  db: Database,
  scope: UnitScope,
  pathId: string,
): Promise<PathCounts | undefined> {
  const seen =
    scope.units === 'all'
      ? sql`true`
      : sql`exists (select 1 from learning_path_learners l join users u on u.id = l.user_id
          where l.path_id = p.id and ${STANDING} and ${personInScope(scope)})`;
  const [found] = await rowsOf<PathCounts>(
    db,
    sql`select p.id::text as "id", p.title, n.learners, n.completed, n.overdue
      from learning_paths p cross join lateral (
        select count(*)::int as learners,
          (count(*) filter (where ${COMPLETE}))::int as completed,
          (count(*) filter (where ${OVERDUE}))::int as overdue
        from learning_path_learners l join users u on u.id = l.user_id ${PROGRESS}
        where l.path_id = p.id and ${STANDING} and ${personInScope(scope)}) n
      where p.id = ${pathId} and p.organisation_id = ${scope.organisationId} and ${seen}`,
  );
  return found;
}
