import { and, asc, eq, exists, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { readInTime } from '../audit-log/time-limit.js';
import { hasText } from '../search-text.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { type CourseKindName, type CourseRow } from './authoring.js';
import { courseInScope } from './course-scope.js';
import { notDeleted } from './not-deleted.js';
import { toPage, type Page } from './paging.js';

const { auditEvents, courses } = schema;

/** The last row of a page: the next page starts after it. */
export interface CourseListKey {
  title: string;
  id: string;
}

export interface CourseFilter {
  organisationId: string;
  search?: string;
  published?: boolean;
  /** Only those that open one thing of their own, or only the others. */
  single?: boolean;
  kind?: CourseKindName;
  /** In any letter case; empty for the courses that have none. */
  category?: string;
  includeSubcategories?: boolean;
  /** Only courses this scope covers: those people in it are or were enrolled in. */
  learnersIn?: UnitScope;
  /** Only courses this person made. One without a record of that is left out. */
  madeBy?: string;
  after?: CourseListKey;
  limit: number;
}

/** How long counting them all may take before the list is shown without the count. */
export const COURSE_COUNT_TIMEOUT_MS = 1000;

const sortTitle = sql<string>`lower(${courses.title})`;

/** In any letter case, as everywhere a category is looked for. */
export const isNamed = (category: string) =>
  eq(sql`lower(${courses.category})`, sql`lower(${category})`);

function inCategory(category: string | undefined, includeSubcategories?: boolean) {
  if (category === undefined) {
    return undefined;
  }
  if (category === '') {
    return isNull(courses.category);
  }
  if (!includeSubcategories) {
    return isNamed(category);
  }
  // Match the entire separator literally. "Sales" includes "Sales / East" but excludes "Salesforce".
  const below = sql`starts_with(lower(${courses.category}), lower(${category + ' / '}))`;
  return or(isNamed(category), below);
}

/** A course made of modules has no kind of its own, and neither has one with nothing in it yet. */
export function isSingle(single: boolean | undefined) {
  if (single === undefined) {
    return undefined;
  }
  return single ? isNotNull(courses.kind) : isNull(courses.kind);
}

// Only the audit log knows who made a course. The organisation and target lead its index.
const isMadeBy = (db: Database, personId: string) =>
  exists(
    db
      .select({ id: auditEvents.id })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.organisationId, courses.organisationId),
          eq(auditEvents.targetType, 'course'),
          eq(auditEvents.targetId, courses.id),
          eq(auditEvents.action, 'course.created'),
          eq(auditEvents.actorType, 'person'),
          eq(auditEvents.actorId, personId),
        ),
      ),
  );

/** What a course must meet to be in the list, whichever page it is on. */
const matching = (db: Database, filter: Omit<CourseFilter, 'after' | 'limit'>) =>
  and(
    eq(courses.organisationId, filter.organisationId),
    notDeleted,
    filter.search ? hasText(courses.title, filter.search) : undefined,
    filter.published === undefined ? undefined : eq(courses.published, filter.published),
    isSingle(filter.single),
    filter.kind ? eq(courses.kind, filter.kind) : undefined,
    inCategory(filter.category, filter.includeSubcategories),
    filter.learnersIn && courseInScope(filter.learnersIn, courses.id),
    filter.madeBy === undefined ? undefined : isMadeBy(db, filter.madeBy),
  );

/**
 * How many courses all the pages of this filter hold together. Undefined when counting takes
 * longer than the timeout: a list is still of use without it.
 */
export async function countCourses(
  db: Database,
  filter: Omit<CourseFilter, 'after' | 'limit'>,
  { timeoutMs = COURSE_COUNT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<number | undefined> {
  const read = await readInTime(db, timeoutMs, (tx) => tx.$count(courses, matching(tx, filter)));
  return read === 'too_slow' ? undefined : read.found;
}

/** Ordered by title without regard to case; searched and paged by the database. */
export async function listCourses(
  db: Database,
  filter: CourseFilter,
): Promise<Page<CourseRow, CourseListKey>> {
  const { after } = filter;
  const rows = await db
    .select({ course: courses, sortTitle })
    .from(courses)
    .where(
      and(
        matching(db, filter),
        after ? sql`(${sortTitle}, ${courses.id}) > (${after.title}, ${after.id})` : undefined,
      ),
    )
    .orderBy(asc(sortTitle), asc(courses.id))
    .limit(filter.limit + 1);
  const page = toPage(rows, filter.limit, (row) => ({ title: row.sortTitle, id: row.course.id }));
  return { items: page.items.map((row) => row.course), next: page.next };
}
