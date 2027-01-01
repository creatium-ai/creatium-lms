import { sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import {
  joinCatalogCourse,
  type CatalogLearner,
  type CatalogCourse,
  type CatalogResult,
} from './catalog.js';
import type { CourseListKey } from './course-list.js';
import { notDeletedIn } from './not-deleted.js';
import { toPage, type Page } from './paging.js';
import { rowsOf } from './raw.js';

interface CourseKey {
  courseId: string;
  organisationId: string;
}

/** Read the course even if there is no settings row. The default is always private. */
export async function readCatalogSetting(db: Database, key: CourseKey) {
  const [course] = await rowsOf<{ enabled: boolean }>(
    db,
    sql`
    select coalesce(s.enabled,false) as enabled from courses c
    left join course_catalog_settings s on s.course_id=c.id and s.organisation_id=c.organisation_id
    where c.id=${key.courseId} and c.organisation_id=${key.organisationId}
    and ${notDeletedIn('c')} and ${openOrganisation(sql`c.organisation_id`)}`,
  );
  return course ?? null;
}

type Change = { courseId: string; enabled: boolean; was: boolean };

/** Turning off discovery leaves earlier enrollments alone. */
export function saveCatalogSetting(db: Database, actor: AuditActor, edit: Change) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    if (!(await isHeldOpen(tx, key.organisationId))) {
      return null;
    }
    const [course] = await rowsOf<{ id: string }>(
      tx,
      sql`
      select c.id from courses c where c.id=${key.courseId}
      and c.organisation_id=${key.organisationId} and ${notDeletedIn('c')} for no key update`,
    );
    if (!course) {
      return null;
    }
    const before = await readCatalogSetting(tx, key);
    if (!before || before.enabled === edit.enabled) {
      return before;
    }
    if (before.enabled !== edit.was) {
      return 'changed_meanwhile' as const;
    }
    await tx.execute(sql`insert into course_catalog_settings (course_id,organisation_id,enabled)
      values (${key.courseId},${key.organisationId},${edit.enabled})
      on conflict (course_id) do update set enabled=excluded.enabled`);
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['catalog'] },
    });
    return { enabled: edit.enabled };
  });
}

type CatalogPerson = Pick<CatalogLearner, 'id' | 'organisationId'>;

function listedFor(who: CatalogPerson) {
  return sql`from courses c
    join course_catalog_settings s on s.course_id=c.id and s.organisation_id=c.organisation_id
    join users u on u.organisation_id=c.organisation_id
    where u.id=${who.id} and u.organisation_id=${who.organisationId} and u.status='active'
    and ${openOrganisation(sql`u.organisation_id`)} and c.published and ${notDeletedIn('c')} and s.enabled`;
}

/** Someone who was taken off a course is not offered it again. */
const neverEnrolled = sql`not exists(
  select 1 from enrolments e where e.course_id=c.id and e.user_id=u.id)`;

/** The menu stays visible even when the learner has joined every listed course. */
export async function hasCatalog(db: Database, who: CatalogPerson): Promise<boolean> {
  const [row] = await rowsOf<{ available: boolean }>(
    db,
    sql`select exists(select 1 ${listedFor(who)}) as available`,
  );
  return row?.available === true;
}

/** Whether the list of `myCatalog` has this course: only then may its picture be seen. */
export async function isOffered(db: Database, who: CatalogPerson, courseId: string) {
  const [row] = await rowsOf<{ id: string }>(
    db,
    sql`select c.id ${listedFor(who)} and c.id=${courseId} and ${neverEnrolled}`,
  );
  return row !== undefined;
}

export type ListedCourse = Omit<CatalogCourse, 'description'>;

/** A page of the courses this person can join, by title without regard to case. */
export async function myCatalog(
  db: Database,
  who: CatalogPerson,
  { after, limit }: { after?: CourseListKey; limit: number },
): Promise<Page<ListedCourse, CourseListKey>> {
  const later = after
    ? sql`and (lower(c.title), c.id) > (${after.title}, ${after.id}::uuid)`
    : sql``;
  const rows = await rowsOf<ListedCourse & { sortTitle: string }>(
    db,
    sql`
    select c.id, c.title, c.category, c.cover_photo as "coverPhoto",
      c.cover_version as "coverVersion", lower(c.title) as "sortTitle"
    ${listedFor(who)} and ${neverEnrolled} ${later}
    order by lower(c.title),c.id limit ${limit + 1}`,
  );
  const page = toPage(rows, limit, ({ sortTitle, id }) => ({ title: sortTitle, id }));
  return { ...page, items: page.items.map(({ sortTitle: _sortTitle, ...course }) => course) };
}

/** Hold the policy throughout the insert so a stale page cannot bypass a later opt-out. */
export function joinListedCourse(
  db: Database,
  who: CatalogLearner,
  courseId: string,
): Promise<CatalogResult> {
  return db.transaction(async (tx) => {
    if (!(await isHeldOpen(tx, who.organisationId))) {
      return 'unavailable' as const;
    }
    // Match saveCatalogSetting's lock order. A concurrent opt-out takes the
    // course lock before updating the policy, so do the same for enrollment.
    const [course] = await rowsOf<{ id: string }>(
      tx,
      sql`
      select c.id from courses c where c.id=${courseId}
      and c.organisation_id=${who.organisationId} and c.published and ${notDeletedIn('c')} for share`,
    );
    if (!course) {
      return 'unavailable' as const;
    }
    const [listed] = await rowsOf<{ id: string }>(
      tx,
      sql`
      select course_id as id from course_catalog_settings where course_id=${courseId}
      and organisation_id=${who.organisationId} and enabled for share`,
    );
    if (!listed) {
      return 'unavailable' as const;
    }
    return joinCatalogCourse(tx, who, courseId, {
      organisationId: who.organisationId,
      courseIds: [listed.id],
    });
  });
}
