import { sql } from 'drizzle-orm';
import { openOrganisation } from '../../company-access.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { countedOtherwise, NOT_FINISHED, settleLearners } from '../items/total.js';
import { type CourseKey } from '../join-rules.js';
import { holdForItems } from '../modules/publish.js';
import { rowsOf } from '../raw.js';

/** How many learners one look goes through. The next look goes on after them. */
const AT_ONCE = 2000;

/** Learners of one course that opens something for some people only. */
export interface LearnersToCount extends CourseKey {
  enrolmentIds: string[];
}
interface Row extends CourseKey {
  enrolmentId: string;
}
/** The last learner that was looked at. Null: from the start. */
export type CountedUpTo = Pick<Row, 'courseId' | 'enrolmentId'> | null;

/**
 * The next learners who are still taking such a course. Nobody tells when a group or a field of a
 * person changes, as many things can do that, so they are looked through in turn. Not who lost the
 * course, or whose access has ended: leaving a group can take the course away with its lessons, and
 * that must not finish it.
 */
export async function learnersToCount(
  db: Database,
  after: CountedUpTo,
  limit = AT_ONCE,
): Promise<{ courses: LearnersToCount[]; upTo: CountedUpTo }> {
  const from = after
    ? sql`(e.course_id, e.id) > (${after.courseId}::uuid, ${after.enrolmentId}::uuid)`
    : sql`true`;
  const rows = await rowsOf<Row>(
    db,
    sql`select e.id::text as "enrolmentId", e.course_id::text as "courseId",
        e.organisation_id::text as "organisationId"
      from enrolments e
      join courses c on c.id = e.course_id and c.published and c.deleted_at is null
      join attempts own on own.enrolment_id = e.id and own.item_id is null and own.number > 0
        and own.completed_at is null
      where e.course_id in (
          select course_id from course_items where opens_for is not null
          union select course_id from course_modules where opens_for is not null)
        and e.removed_at is null and ${stillOpen()} and ${NOT_FINISHED} and ${openOrganisation(sql`e.organisation_id`)} and ${from}
      order by e.course_id, e.id limit ${limit}`,
  );
  const courses = new Map<string, LearnersToCount>();
  for (const { enrolmentId, ...key } of rows) {
    const course = courses.get(key.courseId) ?? { ...key, enrolmentIds: [] };
    course.enrolmentIds.push(enrolmentId);
    courses.set(key.courseId, course);
  }
  const isLast = rows.length < limit;
  return { courses: [...courses.values()], upTo: isLast ? null : (rows.at(-1) ?? null) };
}

/**
 * Counts those again whose lessons became others, and finishes who has done all that is left. Gives
 * how many people that finished. The course is only held when there is somebody to count.
 */
export async function countLearnersAgain(
  db: Database,
  { courseId, organisationId, enrolmentIds }: LearnersToCount,
): Promise<number> {
  const moved = await countedOtherwise(db, courseId, enrolmentIds);
  if (moved.length === 0) {
    return 0;
  }
  return db.transaction(async (tx) => {
    const course = await holdForItems(tx, organisationId, courseId);
    return course?.published ? settleLearners(tx, courseId, moved) : 0;
  });
}
