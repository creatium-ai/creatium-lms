import { type SQL, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { findGradedCourse, type GradedCourse } from '../graded-lessons.js';
import { listMarkedLessons } from '../marked-lessons.js';
import { rowsOf } from '../raw.js';
import { type KeptResult, listKeptResults } from '../scores.js';
import { lessonsNotFor } from '../people-rules/not-for.js';
import { isForThem } from './for-people.js';
import { isRequired } from './shown.js';

/**
 * Whether these results of one person, and the lessons that were marked as completed for them by
 * hand, make a final grade at or above the course's pass grade.
 */
export type PassRule = (
  course: GradedCourse,
  results: readonly KeptResult[],
  marked: ReadonlySet<string> | undefined,
) => boolean;

let passes: PassRule | undefined;

/**
 * Grades are worked out in @open-lms/contracts, from scores that @open-lms/standards reads, and
 * this package knows neither. The API says once, as it starts, how a grade is judged.
 */
export function judgeGradesWith(rule: PassRule): void {
  passes = rule;
}

interface Ready {
  id: string;
  courseId: string;
  organisationId: string;
}

// Nobody in a course without a pass grade, so that course pays for one look and no more.
const readyIn = (courseId: SQL, people: SQL): SQL => sql`
  select e.id::text as "id", c.id::text as "courseId", c.organisation_id::text as "organisationId"
  from enrolments e
  join courses c on c.id = e.course_id and c.deleted_at is null
  where e.course_id = ${courseId} and ${people}
    and c.grades_enabled and c.grade_pass_percent is not null
    and not exists (
      select 1 from course_items i
      where i.course_id = c.id and ${isRequired()} and ${isForThem(sql`i`, sql`e`)}
        and not exists (select 1 from attempts a
          where a.enrolment_id = e.id and a.item_id = i.id and a.completed_at is not null)
        and not exists (select 1 from lesson_marks m
          where m.enrolment_id = e.id and m.item_id = i.id and m.set_aside_at is null))`;

/** The course as it is graded for somebody: a lesson for other people has no place in their grade. */
const without = (course: GradedCourse, notFor: ReadonlySet<string> | undefined): GradedCourse =>
  notFor ? { ...course, lessons: course.lessons.filter(({ id }) => !notFor.has(id)) } : course;

// What is kept of a lesson is far larger than its score.
const AT_ONCE = 100;

/** An empty list of enrollments. */
export const NOBODY = sql`'{}'::uuid[]`;

/**
 * Who has done every required lesson that is for them, or had it marked as completed, and is still
 * not finished: their grade is below the pass grade, or not final yet. Who renews their certificate needs new scores: one from before says nothing
 * of this round. The caller holds the course's own attempts of these people, so no score
 * of theirs changes meanwhile.
 */
export async function heldBackByGrade(
  tx: Database | Transaction,
  courseId: SQL,
  people: SQL,
): Promise<SQL> {
  const ready = await rowsOf<Ready>(tx, readyIn(courseId, people));
  const [first] = ready;
  if (!first) {
    return NOBODY;
  }
  const rule = passes;
  if (!rule) {
    throw new Error('A course has a pass grade, and nothing said how grades are judged.');
  }
  const scope = wholeOrganisation(first.organisationId);
  const course = await findGradedCourse(tx, scope, first.courseId);
  const heldBack: string[] = [];
  for (let start = 0; course && start < ready.length; start += AT_ONCE) {
    const ids = ready.slice(start, start + AT_ONCE).map(({ id }) => id);
    const results = await listKeptResults(tx, first.organisationId, ids, 'this_round');
    const marked = await listMarkedLessons(tx, first.organisationId, ids, 'this_round');
    const notFor = await lessonsNotFor(tx, first.organisationId, ids);
    const ofPerson = (id: string) => results.filter(({ enrolmentId }) => enrolmentId === id);
    heldBack.push(
      ...ids.filter((id) => !rule(without(course, notFor.get(id)), ofPerson(id), marked.get(id))),
    );
  }
  return sql`${sql.param(heldBack)}::uuid[]`;
}
