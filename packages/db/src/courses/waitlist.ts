import { sql, type SQL } from 'drizzle-orm';
import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import { NOTICES, tellPeople } from './join-notices.js';
import { type CourseKey, holdCourse, placesTaken } from './join-rules.js';
import { rowsOf } from './raw.js';

export interface HeldCourse extends CourseKey {
  title: string;
}

/** An active person who never had the course. Anyone else's request is over, and waits to be swept. */
export const stillAsks = sql`exists (select 1 from users u where u.id=r.user_id and u.status='active')
  and not exists (select 1 from enrolments e where e.course_id=r.course_id and e.user_id=r.user_id)`;

/**
 * Gives the course to people who asked, those who came first before the others, and says to whom.
 * Whoever got it some other way meanwhile is left as they are. The requests go by a trigger.
 */
export async function enrolAsked(tx: Transaction, which: SQL, limit: number): Promise<string[]> {
  const given = await rowsOf<{ id: string }>(
    tx,
    sql`insert into enrolments (organisation_id,user_id,course_id)
      select r.organisation_id,r.user_id,r.course_id from course_requests r
      join users p on p.id=r.user_id
      where ${which} and ${stillAsks} and p.status='active'
      order by r.waiting_since,r.created_at,r.id limit ${limit} for share of p
      on conflict (user_id,course_id) do nothing returning user_id::text as id`,
  );
  return given.map(({ id }) => id);
}

interface Free {
  places: number | null;
  taken: number;
  waiting: number;
}

/** How many people can still get the course. Null: no limit. */
export const freeOf = ({ places, taken }: Omit<Free, 'waiting'>): number | null =>
  places === null ? null : Math.max(0, places - taken);

export async function readPlaces(tx: Database, courseId: string): Promise<Free> {
  const [row] = await rowsOf<Free>(
    tx,
    sql`select (select places from course_catalog_settings where course_id=${courseId}) as places,
      ${placesTaken(sql`${courseId}`)} as taken,
      (select count(*)::int from course_requests r
        where r.course_id=${courseId} and r.waiting_since is not null and ${stillAsks}) as waiting`,
  );
  return row;
}

/**
 * Free places go to who waited longest. The caller holds the course, so each goes out once. Gives
 * who got one.
 */
export async function fillPlaces(tx: Transaction, course: HeldCourse): Promise<string[]> {
  const now = await readPlaces(tx, course.courseId);
  const free = Math.min(now.waiting, freeOf(now) ?? now.waiting);
  if (free === 0) {
    return [];
  }
  const waits = sql`r.course_id=${course.courseId} and r.waiting_since is not null`;
  const given = await enrolAsked(tx, waits, free);
  await recordAudit(
    tx,
    nobodyIn(course.organisationId),
    given.map((targetId) => ({
      action: 'enrolment.added',
      targetId,
      details: { courseId: course.courseId },
    })),
  );
  await tellPeople(tx, course, given, NOTICES.placeFree);
  return given;
}

/** After something that may have left a place free. */
export const fillFreePlaces = (db: Database, key: CourseKey): Promise<number> =>
  db.transaction(async (tx) => {
    const course = await holdCourse(tx, key);
    return course ? (await fillPlaces(tx, { ...key, ...course })).length : 0;
  });

const AT_ONCE = 100;

/** Access that ends by itself and a rule that lets people go tell nobody, so this looks. */
export const coursesWithFreePlaces = (db: Database): Promise<CourseKey[]> =>
  rowsOf<CourseKey>(
    db,
    sql`select r.course_id::text as "courseId", r.organisation_id::text as "organisationId"
      from course_requests r join course_catalog_settings s on s.course_id=r.course_id
      where r.waiting_since is not null and ${stillAsks}
        and ${openOrganisation(sql`r.organisation_id`)}
      group by r.course_id,r.organisation_id,s.places
      having s.places is null or s.places > ${placesTaken(sql`r.course_id`)}
      order by min(r.waiting_since) limit ${AT_ONCE}`,
  );

/** Left behind by somebody who asked at the very moment they got the course or were deactivated. */
export async function dropEndedRequests(db: Database): Promise<boolean> {
  const [result] = await rowsOf<{ changed: boolean }>(
    db,
    sql`with dropped as (
      delete from course_requests r
      where not (${stillAsks}) and ${openOrganisation(sql`r.organisation_id`)}
      returning 1
    ) select exists (select 1 from dropped) as changed`,
  );
  return result.changed;
}
