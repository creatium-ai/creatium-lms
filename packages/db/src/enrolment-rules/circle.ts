import { and, eq, inArray, sql } from 'drizzle-orm';
import { courses, enrolmentRules } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type RuleOfCourse } from './types.js';

/** Finishing `from` gives `to`. */
export interface Step {
  from: string;
  to: string;
}

/** The courses of a circle in order. The one the rule gives is the first and the last. */
export interface Circle {
  status: 'circle';
  courses: { id: string; title: string }[];
}

const wayTo = (cameFrom: ReadonlyMap<string, string | undefined>, course: string): string[] => {
  const reversed: string[] = [];
  for (let at: string | undefined = course; at !== undefined; at = cameFrom.get(at)) {
    reversed.push(at);
  }
  return reversed.reverse();
};

/** The shortest way over the rules, with both ends. Undefined when there is none. */
export function wayBetween(steps: readonly Step[], from: string, to: string): string[] | undefined {
  const next = new Map<string, string[]>();
  for (const { from, to } of steps) {
    const following = next.get(from);
    if (following) {
      following.push(to);
    } else {
      next.set(from, [to]);
    }
  }
  const cameFrom = new Map<string, string | undefined>([[from, undefined]]);
  // A map gives what is added to it while it is read, so this goes level by level.
  for (const [course] of cameFrom) {
    if (course === to) {
      return wayTo(cameFrom, to);
    }
    for (const after of next.get(course) ?? []) {
      if (!cameFrom.has(after)) {
        cameFrom.set(after, course);
      }
    }
  }
  return undefined;
}

/** The circle this rule would close with those the organisation has, if any. */
export async function circleOf(db: Database, rule: RuleOfCourse): Promise<Circle | undefined> {
  const { organisationId, courseId, target } = rule;
  if (target.kind !== 'course') {
    return undefined;
  }
  const steps = await db
    .select({ from: sql<string>`${enrolmentRules.afterCourseId}`, to: enrolmentRules.courseId })
    .from(enrolmentRules)
    .where(
      and(eq(enrolmentRules.organisationId, organisationId), eq(enrolmentRules.kind, 'course')),
    );
  const way = wayBetween(steps, courseId, target.afterCourseId);
  if (!way) {
    return undefined;
  }
  const named = await db
    .select({ id: courses.id, title: courses.title })
    .from(courses)
    .where(inArray(courses.id, way));
  const titles = new Map(named.map(({ id, title }) => [id, title]));
  const circle = [...way, courseId];
  return { status: 'circle', courses: circle.map((id) => ({ id, title: titles.get(id) ?? '' })) };
}
