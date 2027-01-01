import { sql, type SQL } from 'drizzle-orm';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import {
  joinCatalogCourse,
  type CatalogLearner,
  type CatalogCourse,
  type CatalogResult,
} from './catalog.js';
import type { CourseListKey } from './course-list.js';
import { codeOpen } from './join-code.js';
import { notDeletedIn } from './not-deleted.js';
import { toPage, type Page } from './paging.js';
import { rowsOf } from './raw.js';

type CatalogPerson = Pick<CatalogLearner, 'id' | 'organisationId'>;

/** Shown on the page with all courses: anyone may join, or whoever has the code. */
const isListed = sql`(s.enabled or (s.join_code_listed and ${codeOpen}))`;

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
  exists(db, who, sql`(s.enabled or ${codeOpen})`);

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

export type ListedCourse = Omit<CatalogCourse, 'description'> & { needsCode?: true };

interface CatalogPage {
  after?: CourseListKey;
  limit: number;
  /** Also the courses that ask for a code. */
  codes?: boolean;
}

/** A page of the courses this person can join, by title without regard to case. */
export async function myCatalog(
  db: Database,
  who: CatalogPerson,
  { after, limit, codes = false }: CatalogPage,
): Promise<Page<ListedCourse, CourseListKey> & { hasCodes?: true }> {
  const later = after
    ? sql`and (lower(c.title), c.id) > (${after.title}, ${after.id}::uuid)`
    : sql``;
  const rows = await rowsOf<ListedCourse & { sortTitle: string; asks: boolean }>(
    db,
    sql`
    select c.id, c.title, c.category, c.cover_photo as "coverPhoto",
      c.cover_version as "coverVersion", lower(c.title) as "sortTitle", not s.enabled as asks
    ${offeredFor(who, codes ? isListed : sql`s.enabled`)} and ${neverEnrolled} ${later}
    order by lower(c.title),c.id limit ${limit + 1}`,
  );
  const page = toPage(rows, limit, ({ sortTitle, id }) => ({ title: sortTitle, id }));
  const items = page.items.map(({ sortTitle: _sortTitle, asks, ...course }) => ({
    ...course,
    ...(asks && { needsCode: true as const }),
  }));
  const hasCodes = codes && (await exists(db, who, codeOpen));
  return { ...page, items, ...(hasCodes && { hasCodes: true as const }) };
}

/** Hold the policy throughout the insert so a stale page cannot bypass a later opt-out. */
async function joinWhere(
  tx: Database,
  who: CatalogLearner,
  courseId: string,
  policy: SQL,
): Promise<CatalogResult> {
  // Match saveCatalogSetting's lock order. A concurrent opt-out takes the
  // course lock before updating the policy, so do the same for enrollment.
  const [course] = await rowsOf<{ id: string }>(
    tx,
    sql`
    select c.id from courses c where c.id=${courseId}
    and c.organisation_id=${who.organisationId} and c.published and ${notDeletedIn('c')} for share`,
  );
  if (!course) {
    return 'unavailable';
  }
  const [listed] = await rowsOf<{ id: string }>(
    tx,
    sql`
    select s.course_id as id from course_catalog_settings s where s.course_id=${courseId}
    and s.organisation_id=${who.organisationId} and ${policy} for share`,
  );
  if (!listed) {
    return 'unavailable';
  }
  return joinCatalogCourse(tx, who, courseId, {
    organisationId: who.organisationId,
    courseIds: [listed.id],
  });
}

export function joinListedCourse(
  db: Database,
  who: CatalogLearner,
  courseId: string,
): Promise<CatalogResult> {
  return db.transaction(async (tx) =>
    (await isHeldOpen(tx, who.organisationId))
      ? joinWhere(tx, who, courseId, sql`s.enabled`)
      : 'unavailable',
  );
}

interface CodeTyped {
  /** As it is kept: capitals, without spaces. */
  code: string;
  /** Only this course will do. */
  courseId?: string;
}

/**
 * Finds the course of the person's own company by its code. Null for every reason not to: no such
 * course, another code, an old one, or not for this person. Nobody is told which.
 */
export function joinByCode(db: Database, who: CatalogLearner, typed: CodeTyped) {
  return db.transaction(async (tx) => {
    if (!(await isHeldOpen(tx, who.organisationId))) {
      return null;
    }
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
