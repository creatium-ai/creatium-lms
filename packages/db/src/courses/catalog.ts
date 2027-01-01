import { sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { lockFollowers } from './followers.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf } from './raw.js';

/** Taken from the signed-in person, never from the enrolment request. */
export interface CatalogLearner {
  organisationId: string;
  id: string;
  requestId: string | null;
}

/** Server-side selection for this company. No selection means no catalog. */
export interface CatalogSelection {
  organisationId: string;
  courseIds: readonly string[];
}

export interface CatalogCourse {
  id: string;
  title: string;
  category: string | null;
  description: string | null;
  coverPhoto: string | null;
  /** Of an uploaded picture: `isOffered` says who may see it. */
  coverVersion: string | null;
}

function available(learner: CatalogLearner, selection: CatalogSelection | null) {
  return selection?.organisationId === learner.organisationId ? selection.courseIds : [];
}

/** The same tests apply to viewing and joining, even if the catalog page is stale. */
function offeredTo(learner: CatalogLearner) {
  return sql`from courses c
    join users u on u.organisation_id = c.organisation_id
    where u.id = ${learner.id} and u.organisation_id = ${learner.organisationId}
      and u.status = 'active' and ${openOrganisation(sql`u.organisation_id`)}
      and c.published and ${notDeletedIn('c')}`;
}

/** Do not expose lesson URLs or show courses already assigned, removed or past their end. */
export async function catalogCourses(
  db: Database,
  learner: CatalogLearner,
  selection: CatalogSelection | null = null,
): Promise<CatalogCourse[]> {
  const ids = available(learner, selection);
  if (ids.length === 0) {
    return [];
  }
  return rowsOf<CatalogCourse>(
    db,
    sql`select c.id, c.title, c.category, c.description, c.cover_photo as "coverPhoto",
          c.cover_version as "coverVersion"
        ${offeredTo(learner)} and c.id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})
        and not exists (select 1 from enrolments e where e.user_id = u.id and e.course_id = c.id)
        order by lower(c.title), c.id`,
  );
}

export type CatalogResult = 'joined' | 'already_enrolled' | 'unavailable';

/** An existing rule, path or manual enrolment must never be rewritten by a learner. */
export async function existing(
  db: Database,
  learner: CatalogLearner,
  courseId: string,
): Promise<CatalogResult> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    sql`select c.id ${offeredTo(learner)} and c.id = ${courseId}
        and exists (select 1 from enrolments e where e.user_id = u.id and e.course_id = c.id
          and e.removed_at is null and ${stillOpen()})`,
  );
  return row ? 'already_enrolled' : 'unavailable';
}

/** Insert once, never restore lost access. Record a new enrolment in the same transaction. */
export async function joinCatalogCourse(
  db: Database,
  learner: CatalogLearner,
  courseId: string,
  selection: CatalogSelection | null = null,
): Promise<CatalogResult> {
  if (!available(learner, selection).includes(courseId)) {
    return 'unavailable';
  }
  return db.transaction(async (tx) => {
    if (!(await isHeldOpen(tx, learner.organisationId))) {
      return 'unavailable' as const;
    }
    await lockFollowers(tx, { organisationId: learner.organisationId, courseId });
    const [row] = await rowsOf<{ id: string }>(
      tx,
      sql`insert into enrolments (organisation_id, user_id, course_id)
          select u.organisation_id, u.id, c.id ${offeredTo(learner)} and c.id = ${courseId}
          for share of u, c
          on conflict (user_id, course_id) do nothing returning id`,
    );
    if (!row) {
      return existing(tx, learner, courseId);
    }
    await recordAudit(tx, learner, {
      action: 'enrolment.added',
      targetId: learner.id,
      details: { courseId },
    });
    return 'joined' as const;
  });
}
