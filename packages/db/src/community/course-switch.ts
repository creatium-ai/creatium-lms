import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { holdCourse } from '../courses/announcements/create.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { communityCourses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CommunitySwitch, getCommunitySettings } from './settings.js';

const columns = { enabled: communityCourses.enabled, version: communityCourses.version };

/** On as soon as the company has Community. Version 0: nobody changed it. */
async function read(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<CommunitySwitch> {
  const [row] = await db
    .select(columns)
    .from(communityCourses)
    .where(
      and(
        eq(communityCourses.organisationId, organisationId),
        eq(communityCourses.courseId, courseId),
      ),
    );
  return (row as typeof row | undefined) ?? { enabled: true, version: 0 };
}

/** Undefined while the company has no Community, or for a course it does not have. */
export function getCourseDiscussion(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<CommunitySwitch | undefined> {
  return db.transaction(async (tx) => {
    const { enabled } = await getCommunitySettings(tx, organisationId);
    const course = enabled ? await holdCourse(tx, organisationId, courseId) : undefined;
    return course && read(tx, organisationId, courseId);
  });
}

/** What people wrote is kept while it is off. Only the notices go: they would lead nowhere. */
const dropNotices = (tx: Transaction, organisationId: string, courseId: string) =>
  tx.execute(sql`delete from notifications n using community_posts p
    where n.organisation_id = ${organisationId} and p.id = n.community_post_id
      and p.organisation_id = n.organisation_id and p.course_id = ${courseId}`);

async function save(
  tx: Transaction,
  actor: PeopleActor,
  courseId: string,
  { enabled, version }: CommunitySwitch,
): Promise<CommunitySwitch> {
  const { organisationId } = actor;
  const next = { enabled, version: version + 1 };
  await tx
    .insert(communityCourses)
    .values({ courseId, organisationId, ...next })
    .onConflictDoUpdate({ target: communityCourses.courseId, set: next });
  if (!enabled) {
    await dropNotices(tx, organisationId, courseId);
  }
  await recordAudit(tx, actor, {
    action: enabled ? 'community.course_turned_on' : 'community.course_turned_off',
    targetId: courseId,
    details: {},
  });
  return next;
}

export type DiscussionChange =
  | { status: 'updated'; settings: CommunitySwitch }
  | { status: 'conflict' | 'not_allowed' | 'not_found' };

/** Turns the space of one course on or off. Whoever writes waits for it at the settings. */
export function updateCourseDiscussion(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { courseId, ...wanted }: CommunitySwitch & { courseId: string },
): Promise<DiscussionChange> {
  return db.transaction(async (tx): Promise<DiscussionChange> => {
    const { organisationId } = actor;
    const scene = await openScene(tx, actor, policy);
    const course = scene && (await holdCourse(tx, organisationId, courseId));
    await holdOpenCompany(tx, organisationId, 'share');
    if (!scene || !(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    const { enabled } = await getCommunitySettings(tx, organisationId, 'no key update');
    if (!course || !enabled) {
      return { status: 'not_found' };
    }
    const before = await read(tx, organisationId, courseId);
    // Asking for what is there already is a retry after a lost answer, whatever version it names.
    if (before.enabled === wanted.enabled) {
      return { status: 'updated', settings: before };
    }
    return before.version === wanted.version
      ? { status: 'updated', settings: await save(tx, actor, courseId, wanted) }
      : { status: 'conflict' };
  });
}

/** A copy of a course has its space off when the course has. None of the posts come along. */
export async function copyCourseDiscussion(
  tx: Transaction,
  from: string,
  to: { id: string; organisationId: string },
): Promise<void> {
  const { enabled } = await read(tx, to.organisationId, from);
  if (!enabled) {
    const row = { courseId: to.id, organisationId: to.organisationId, enabled, version: 1 };
    await tx.insert(communityCourses).values(row);
  }
}
