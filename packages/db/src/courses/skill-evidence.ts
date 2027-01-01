import { and, desc, eq, exists, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { attempts, courses, courseSkills, enrolments, skills } from '../schema.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';
import { visibleTo } from './my-course.js';
import { notDeleted } from './not-deleted.js';
import { covers } from './person-in-scope.js';
import { renewing } from './renewing.js';

/** The day as it was marked by hand, or as the clock had it in UTC. */
const completedOn = sql<
  string | null
>`coalesce(${enrolments.completedDay}, (${enrolments.completedAt} at time zone 'UTC')::date)::text`;
const shown = { id: courses.id, title: courses.title };
const supports = and(
  eq(courseSkills.courseId, courses.id),
  eq(courseSkills.organisationId, enrolments.organisationId),
);

interface Learner {
  organisationId: string;
  userId: string;
}

export interface SkillCourse {
  id: string;
  title: string;
  state: 'not_started' | 'in_progress' | 'completed';
  completedOn: string | null;
}

function stateOf(finishedOn: string | null, isBegun: boolean): SkillCourse['state'] {
  if (finishedOn !== null) {
    return 'completed';
  }
  return isBegun ? 'in_progress' : 'not_started';
}

/** As on the page of the course: one they take again to renew is not completed until it is done. */
const completedAt = sql`case when not ${renewing} then ${enrolments.completedAt} end`;

/** The person's own courses for one skill, the newest finished first. Nothing here is a level. */
export async function listMySkillCourses(
  db: Database,
  learner: Learner,
  skillId: string,
  limit: number,
): Promise<SkillCourse[]> {
  const begun = exists(
    db
      .select({ id: attempts.id })
      .from(attempts)
      .where(
        and(
          eq(attempts.enrolmentId, enrolments.id),
          isNull(attempts.itemId),
          // One set aside, of an earlier round, has a number below zero.
          gt(attempts.number, 0),
        ),
      ),
  );
  const rows = await db
    .select({ ...shown, completedOn, renewing, begun: sql<boolean>`${begun}` })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseSkills, supports)
    .where(and(visibleTo(learner), notDeleted, eq(courseSkills.skillId, skillId)))
    .orderBy(sql`${completedAt} desc nulls last`, courses.title, courses.id)
    .limit(limit);
  return rows.map(({ begun: isBegun, renewing: isRenewing, completedOn: finishedOn, ...course }) =>
    isRenewing
      ? { ...course, completedOn: null, state: 'in_progress' }
      : { ...course, completedOn: finishedOn, state: stateOf(finishedOn, isBegun) },
  );
}

export interface SkillEvidence {
  courses: {
    id: string;
    title: string;
    completedOn: string;
    skills: { id: string; name: string }[];
  }[];
  more: boolean;
}

const skillsOf = sql<{ id: string; name: string }[]>`(
  select json_agg(json_build_object('id', s.id, 'name', s.name) order by lower(s.name), s.id)
  from ${courseSkills} link join ${skills} s on s.id = link.skill_id
    and s.organisation_id = link.organisation_id
  where link.course_id = ${courses.id})`;

/** What a person in the scope finished for any skill, newest first. Undefined for anyone else. */
export async function readSkillEvidence(
  db: Database,
  scope: UnitScope,
  userId: string,
  limit: number,
): Promise<SkillEvidence | undefined> {
  if (!(await covers(db, scope, userId))) {
    return undefined;
  }
  const linked = exists(db.select({ id: courseSkills.skillId }).from(courseSkills).where(supports));
  const rows = await db
    .select({ ...shown, completedOn: sql<string>`${completedOn}`, skills: skillsOf })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(
      and(
        visibleTo({ organisationId: scope.organisationId, userId }),
        // Again, for someone who left the scope since the look above.
        personInScope(scope, enrolments.userId),
        isNotNull(enrolments.completedAt),
        notDeleted,
        linked,
      ),
    )
    .orderBy(desc(enrolments.completedAt), courses.id)
    .limit(limit + 1);
  return { courses: rows.slice(0, limit), more: rows.length > limit };
}
