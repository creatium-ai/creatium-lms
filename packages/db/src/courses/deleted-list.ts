import { and, desc, eq, sql } from 'drizzle-orm';
import { courses, users } from '../schema.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { DELETED_COURSE_DAYS } from './delete-for-good.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { type ModuleTotals, moduleTotals } from './modules/read.js';
import { isDeleted } from './not-deleted.js';
import { type Page, toPage } from './paging.js';
import { timeText } from './raw.js';

export interface DeletedCourseRow {
  id: string;
  title: string;
  category: string | null;
  moduleCounts?: ModuleTotals;
  deletedAt: Date;
  /** Tells this deletion from an earlier or later one of the same course. */
  deletion: string;
  /** Their name. Without one it is their address, or null for who may not see addresses. */
  deletedBy: string | null;
  keptUntil: Date;
}

export interface DeletedCourseFilter {
  organisationId: string;
  /** Whether the reader may see people, and so the address of someone without a name. */
  mayReadPeople: boolean;
  search?: string;
  after?: EnrolmentKey;
  limit: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const keptUntil = (deletedAt: Date): Date =>
  new Date(deletedAt.getTime() + DELETED_COURSE_DAYS * DAY_MS);

const askedFor = ({ organisationId, search, after }: DeletedCourseFilter) =>
  and(
    eq(courses.organisationId, organisationId),
    isDeleted,
    search ? hasText(courses.title, search) : undefined,
    after
      ? sql`(${courses.deletedAt}, ${courses.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
      : undefined,
  );

const nameFor = (mayReadPeople: boolean) =>
  mayReadPeople
    ? sql<string | null>`coalesce(${users.displayName}, ${users.email})`
    : users.displayName;

/** The deleted courses that can still be brought back, the last one deleted first. */
export async function listDeletedCourses(
  db: Database,
  filter: DeletedCourseFilter,
): Promise<Page<DeletedCourseRow, EnrolmentKey>> {
  const { id, title, category, hasModules } = courses;
  const rows = await db
    .select({
      course: { id, title, category, hasModules },
      deletedAt: sql<Date>`${courses.deletedAt}`.mapWith(courses.deletedAt),
      at: timeText(sql`${courses.deletedAt}`),
      deletedBy: nameFor(filter.mayReadPeople),
    })
    .from(courses)
    .leftJoin(users, eq(users.id, courses.deletedBy))
    .where(askedFor(filter))
    .orderBy(desc(courses.deletedAt), desc(courses.id))
    .limit(filter.limit + 1);
  const page = toPage(rows, filter.limit, ({ at, course }) => ({ at, id: course.id }));
  const totals = await moduleTotals(
    db,
    page.items.map(({ course }) => course),
  );
  const items = page.items.map(({ course, at, deletedAt, deletedBy }) => ({
    id: course.id,
    title: course.title,
    category: course.category,
    moduleCounts: totals.get(course.id),
    deletedAt,
    deletion: at,
    deletedBy,
    keptUntil: keptUntil(deletedAt),
  }));
  return { items, next: page.next };
}
