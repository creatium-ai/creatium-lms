import { sql, type SQL } from 'drizzle-orm';
import type { Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import type { CatalogLearner, CatalogCourse } from './catalog.js';
import type { CourseListKey } from './course-list.js';
import { codeOpen } from './join-code.js';
import { enterCourse, type JoinResult } from './join-requests.js';
import { holdCourse, placesTaken, type WayIn, wayIn } from './join-rules.js';
import { notDeletedIn } from './not-deleted.js';
import { toPage, type Page } from './paging.js';
import { rowsOf } from './raw.js';

type CatalogPerson = Pick<CatalogLearner, 'id' | 'organisationId'>;

/** They asked for the course or wait for a place. Where a code is needed, they had it. */
const hasAsked = sql`exists (select 1 from course_requests r
  where r.course_id=c.id and r.user_id=u.id)`;

/** No code is needed, or not once more: their request stays, also when the code is over. */
const isOpen = sql`(s.enabled or (s.join_code is not null and ${hasAsked}))`;

/** Shown on the page with all courses: also to people who still need the code. */
const isListed = sql`(${isOpen} or (s.join_code_listed and ${codeOpen}))`;

function offeredFor(who: CatalogPerson, policy: SQL) {
  return sql`from courses c
    join course_catalog_settings s on s.course_id=c.id and s.organisation_id=c.organisation_id
    join users u on u.organisation_id=c.organisation_id
    where u.id=${who.id} and u.organisation_id=${who.organisationId} and u.status='active'
    and ${openOrganisation(sql`u.organisation_id`)} and c.published and ${notDeletedIn('c')} and ${policy}`;
}

async function exists(db: Database, who: CatalogPerson, policy: SQL): Promise<boolean> {
  const [row] = await rowsOf<{ available: boolean }>(
    db,
    sql`select exists(select 1 ${offeredFor(who, policy)}) as available`,
  );
  return row?.available === true;
}

/** Kept even when the learner has joined every listed course. A course only a code finds counts. */
export const hasCatalog = (db: Database, who: CatalogPerson): Promise<boolean> =>
  exists(db, who, sql`(${isOpen} or ${codeOpen})`);

/** Someone who was taken off a course is not offered it again. */
const neverEnrolled = sql`not exists(
  select 1 from enrolments e where e.course_id=c.id and e.user_id=u.id)`;

/** Whether the list of `myCatalog` has this course: only then may its picture be seen. */
export async function isOffered(db: Database, who: CatalogPerson, courseId: string) {
  const [row] = await rowsOf<{ id: string }>(
    db,
    sql`select c.id ${offeredFor(who, isListed)} and c.id=${courseId} and ${neverEnrolled}`,
  );
  return row !== undefined;
}

/** What the person can do about a course, or did. Left out of a course they can join now. */
export type OfferState = Exclude<WayIn, 'join'> | 'requested' | 'waitlisted';
type Shown = Omit<CatalogCourse, 'description'>;
export type ListedCourse = Shown & { join?: OfferState; needsCode?: true };

interface OfferRow extends Shown {
  sortTitle: string;
  askFirst: boolean;
  places: number | null;
  taken: number;
  request: 'requested' | 'waitlisted' | null;
  open: boolean;
}

function stateOf({ request, taken, ...rules }: OfferRow): OfferState | null {
  const way = wayIn(rules, taken);
  // Somebody who asked when that was needed can just join once it is not.
  if (request === 'waitlisted' || (request !== null && way === 'ask')) {
    return request;
  }
  return way === 'join' ? null : way;
}

function toOffer(row: OfferRow): ListedCourse {
  const { id, title, category, coverPhoto, coverVersion } = row;
  const course = { id, title, category, coverPhoto, coverVersion };
  if (!row.open) {
    return { ...course, needsCode: true };
  }
  const join = stateOf(row);
  return { ...course, ...(join && { join }) };
}

interface CatalogPage {
  after?: CourseListKey;
  limit: number;
  /** Also the courses that ask for a code. */
  codes?: boolean;
  /** Only this course, and only its code. */
  courseId?: string;
}

/** A page of the courses this person can join, by title without regard to case. */
export async function myCatalog(
  db: Database,
  who: CatalogPerson,
  { after, limit, codes = false, courseId }: CatalogPage,
): Promise<Page<ListedCourse, CourseListKey> & { hasCodes?: true }> {
  const later = after
    ? sql`and (lower(c.title), c.id) > (${after.title}, ${after.id}::uuid)`
    : sql``;
  const one = courseId ? sql`and c.id=${courseId} and ${neverEnrolled}` : sql``;
  const rows = await rowsOf<OfferRow>(
    db,
    sql`
    select c.id, c.title, c.category, c.cover_photo as "coverPhoto",
      c.cover_version as "coverVersion", lower(c.title) as "sortTitle", ${isOpen} as open,
      s.ask_first as "askFirst", s.places,
      case when s.places is null then 0 else ${placesTaken(sql`c.id`)} end as taken,
      (select case when r.waiting_since is null then 'requested' else 'waitlisted' end
        from course_requests r where r.course_id=c.id and r.user_id=u.id) as request
    ${offeredFor(who, codes ? isListed : sql`s.enabled`)} and ${neverEnrolled} ${later} ${one}
    order by lower(c.title),c.id limit ${limit + 1}`,
  );
  const page = toPage(rows, limit, ({ sortTitle, id }) => ({ title: sortTitle, id }));
  const hasCodes = codes && (await exists(db, who, sql`${codeOpen} ${one}`));
  return { ...page, items: page.items.map(toOffer), ...(hasCodes && { hasCodes: true as const }) };
}

/** Hold the policy throughout the insert so a stale page cannot bypass a later opt-out. */
async function joinWhere(
  tx: Transaction,
  who: CatalogLearner,
  courseId: string,
  policy: SQL,
): Promise<JoinResult> {
  const key = { courseId, organisationId: who.organisationId };
  // Changing the setting holds the course too, so it waits for this.
  const course = await holdCourse(tx, key);
  const [found] = await rowsOf<{ id: string }>(
    tx,
    sql`select c.id ${offeredFor(who, policy)} and c.id=${courseId}`,
  );
  return course && found ? enterCourse(tx, who, { ...key, ...course }) : 'unavailable';
}

export const joinListedCourse = (
  db: Database,
  who: CatalogLearner,
  courseId: string,
): Promise<JoinResult> => db.transaction((tx) => joinWhere(tx, who, courseId, isOpen));

interface CodeTyped {
  /** As it is kept: capitals, without spaces. */
  code: string;
  /** Only this course will do. */
  courseId?: string;
}

/**
 * Finds the course of the person's own company by its code. Null for every reason not to: no such
 * course, another code, an old one, or not for this person. Nobody is told which. Who has the code
 * still asks first, or waits for a place, where the course says so.
 */
export function joinByCode(db: Database, who: CatalogLearner, typed: CodeTyped) {
  return db.transaction(async (tx) => {
    const isCode = sql`s.join_code=${typed.code} and ${codeOpen}`;
    const [found] = await rowsOf<{ id: string }>(
      tx,
      sql`select s.course_id as id from course_catalog_settings s
        where s.organisation_id=${who.organisationId} and ${isCode}`,
    );
    if (!found || (typed.courseId && typed.courseId.toLowerCase() !== found.id)) {
      return null;
    }
    const status = await joinWhere(tx, who, found.id, isCode);
    return status === 'unavailable' ? null : { status, courseId: found.id };
  });
}
