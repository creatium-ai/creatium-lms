import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { enrolments, personSortName, users } from '../schema.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { enrolledIn } from './course-scope.js';
import { toPage, type Page } from './paging.js';
import { countedInReports } from './progress-counts.js';

/** The last person of a page. */
export interface GradebookKey {
  sortName: string;
  id: string;
}

export interface GradebookRequest {
  scope: UnitScope;
  courseId: string;
  search?: string;
  after?: GradebookKey;
  limit: number;
}

export interface GradebookPerson {
  enrolmentId: string;
  userId: string;
  displayName: string | null;
  /** Only for someone without a name. */
  email: string | null;
}

// What the reader sees of a person, and so all that a search may tell them about.
const shownName = sql`coalesce(${users.displayName}, ${users.email})`;

const beyond = (after: GradebookKey | undefined): SQL | undefined =>
  after && sql`(${personSortName}, ${users.id}) > (${after.sortName}, ${after.id}::uuid)`;

/**
 * The people of a course in the scope, by name: those who have it now, as in the counts, so nobody
 * who was removed or deactivated. The caller has checked that the course may be read.
 */
export async function listGradebookPeople(
  db: Database,
  { scope, courseId, search, after, limit }: GradebookRequest,
): Promise<Page<GradebookPerson, GradebookKey>> {
  const rows = await db
    .select({
      enrolmentId: enrolments.id,
      userId: users.id,
      displayName: users.displayName,
      email: sql<string | null>`case when ${users.displayName} is null then ${users.email} end`,
      sortName: personSortName,
    })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(enrolments.courseId, courseId),
        eq(enrolments.organisationId, scope.organisationId),
        countedInReports,
        enrolledIn(scope),
        search === undefined ? undefined : hasText(shownName, search),
        beyond(after),
      ),
    )
    .orderBy(asc(personSortName), asc(users.id))
    .limit(limit + 1);
  const page = toPage(rows, limit, ({ sortName, userId }) => ({ sortName, id: userId }));
  return { items: page.items.map(({ sortName: _sortName, ...person }) => person), next: page.next };
}
