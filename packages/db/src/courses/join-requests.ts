import { sql, type SQL } from 'drizzle-orm';
import type { Transaction } from '../audit.js';
import type { Database } from '../sign-in.js';
import { type CatalogLearner, type CatalogResult, existing, joinCatalogCourse } from './catalog.js';
import { readCatalogSetting } from './catalog-settings.js';
import {
  type CourseKey,
  holdCourse,
  type JoinRulesNow,
  readJoinRules,
  wayIn,
} from './join-rules.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf, timeText } from './raw.js';
import { fillPlaces, type HeldCourse, stillAsks } from './waitlist.js';

export type JoinResult = CatalogResult | 'requested' | 'waitlisted';

/**
 * One request for each person and course. Who asked before keeps their turn. The time is that of
 * now and not of the start, so one that waited for the course is not older than the last notice.
 */
async function ask(tx: Transaction, who: CatalogLearner, courseId: string, waits: boolean) {
  const [row] = await rowsOf<{ waits: boolean }>(
    tx,
    sql`insert into course_requests (organisation_id,course_id,user_id,created_at,waiting_since)
      select u.organisation_id,${courseId},u.id,clock_timestamp(),${waits ? sql`clock_timestamp()` : sql`null`}
      from users u where u.id=${who.id} and u.organisation_id=${who.organisationId}
        and u.status='active' and not exists (
          select 1 from enrolments e where e.user_id=u.id and e.course_id=${courseId})
      for share of u
      on conflict (course_id,user_id) do update
        set waiting_since=coalesce(course_requests.waiting_since,excluded.waiting_since)
      returning waiting_since is not null as waits`,
  );
  return row;
}

/**
 * Lets a person into a course they may find: at once, or as a request, or on the waitlist. Every
 * way for people to join by themselves ends here. The caller holds the course and the company.
 */
export async function enterCourse(
  tx: Transaction,
  who: CatalogLearner,
  course: HeldCourse,
): Promise<JoinResult> {
  const { courseId } = course;
  // Whoever waited has a place before somebody who comes now.
  if ((await fillPlaces(tx, course)).includes(who.id.toLowerCase())) {
    return 'joined';
  }
  const rules = await readJoinRules(tx, course);
  const way = rules && wayIn(rules, rules.taken);
  const selection = { organisationId: who.organisationId, courseIds: [courseId] };
  if (way === null) {
    return 'unavailable';
  }
  if (way === 'join') {
    return joinCatalogCourse(tx, who, courseId, selection);
  }
  const asked = await ask(tx, who, courseId, way === 'waitlist');
  if (!asked) {
    return existing(tx, who, courseId);
  }
  return asked.waits ? 'waitlisted' : 'requested';
}

/** Takes back a request, or leaves the waitlist. Says what the person can do about the course now. */
export const takeBackRequest = (db: Database, who: CatalogLearner, courseId: string) =>
  db.transaction(async (tx) => {
    const key = { courseId, organisationId: who.organisationId };
    // Held, so a place is not given to them while they leave.
    if (!(await holdCourse(tx, key))) {
      return null;
    }
    await tx.execute(sql`delete from course_requests where course_id=${courseId}
      and user_id=${who.id} and organisation_id=${who.organisationId}`);
    const isIn = (await existing(tx, who, courseId)) === 'already_enrolled';
    const rules = await readJoinRules(tx, key);
    const needsCode = (await readCatalogSetting(tx, key))?.code !== undefined;
    return { isIn, needsCode, way: rules?.offered ? wayIn(rules, rules.taken) : null };
  });

export interface CourseRequestRow {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  /** Since when they ask, or wait. */
  since: string;
}
export interface RequestList {
  total: number;
  people: CourseRequestRow[];
}
export interface CourseRequestsNow extends JoinRulesNow {
  requests: RequestList;
  waitlist: RequestList;
}

/** The first ones. The others move up as these are answered. */
export const REQUESTS_SHOWN = 100;

async function listOf(db: Database, { courseId }: CourseKey, waits: SQL): Promise<RequestList> {
  const rows = await rowsOf<CourseRequestRow & { total: number }>(
    db,
    sql`select r.id::text as id, p.id::text as "userId", p.display_name as name, p.email,
      ${timeText(sql`coalesce(r.waiting_since,r.created_at)`)} as since,
      (count(*) over ())::int as total
    from course_requests r join users p on p.id=r.user_id
    where r.course_id=${courseId} and r.waiting_since is ${waits} and ${stillAsks}
    order by r.waiting_since,r.created_at,r.id limit ${REQUESTS_SHOWN}`,
  );
  return { total: rows[0]?.total ?? 0, people: rows.map(({ total: _total, ...row }) => row) };
}

export async function readCourseRequests(
  db: Database,
  key: CourseKey,
): Promise<CourseRequestsNow | null> {
  const rules = await readJoinRules(db, key);
  return (
    rules && {
      ...rules,
      requests: await listOf(db, key, sql`null`),
      waitlist: await listOf(db, key, sql`not null`),
    }
  );
}

export interface AskedCourse {
  id: string;
  title: string;
  requests: number;
}

/** Where somebody has to say yes to people, so that whoever may do that finds it. */
export async function readAskedCourses(
  db: Database,
  { organisationId, limit }: { organisationId: string; limit: number },
): Promise<{ courses: AskedCourse[]; more: number }> {
  const rows = await rowsOf<AskedCourse & { total: number }>(
    db,
    sql`select c.id::text as id, c.title, count(*)::int as requests,
      (count(*) over ())::int as total
    from course_requests r join courses c
      on c.id=r.course_id and c.organisation_id=r.organisation_id
    where r.organisation_id=${organisationId} and r.waiting_since is null
      and ${notDeletedIn('c')} and ${stillAsks}
    group by c.id,c.title order by min(r.created_at),c.id limit ${limit}`,
  );
  const courses = rows.map(({ id, title, requests }) => ({ id, title, requests }));
  return { courses, more: (rows[0]?.total ?? 0) - courses.length };
}
