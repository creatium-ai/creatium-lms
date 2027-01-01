import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { notDeleted } from '../courses/not-deleted.js';
import { openScene, stillAllowed } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { auditEvents, courses, notifications, notificationPeople, orgUnits } from '../schema.js';
import type { Database } from '../sign-in.js';
import { listNotifications, type AdminNotificationRow } from './read.js';
import {
  checkPeople,
  lockAudience,
  savedGroup,
  type NotificationAudience,
  type UnavailablePeople,
} from './groups.js';
import { sendIfDue } from './send.js';

export const DAILY_NOTIFICATIONS = 20;
const created = 'notification.created';
const teamKind = 'team';
const courseKind = 'course';
const forbidden = 'not_allowed';
const missing = 'not_found';
const share = 'share';

interface Draft {
  title: string;
  message: string;
  audience: NotificationAudience;
  courseId?: string;
  sendAt?: string;
}

// A canceled notification still counts toward the UTC day's limit.
export async function atLimit(tx: Transaction, organisationId: string) {
  await holdOpenCompany(tx, organisationId, 'no key update');
  const count = await tx.$count(
    auditEvents,
    and(
      eq(auditEvents.organisationId, organisationId),
      sql`${auditEvents.action} in (${created},'notification.reminded')`,
      gte(auditEvents.createdAt, sql`date_trunc('day',now(),'UTC')`),
    ),
  );
  return count >= DAILY_NOTIFICATIONS;
}

export async function courseName(tx: Transaction, organisationId: string, id: string) {
  const [course] = await tx
    .select({ title: courses.title })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), eq(courses.id, id), notDeleted))
    .for(share);
  return course?.title;
}

const misses = async (tx: Transaction, org: string, courseId: string | undefined) =>
  courseId !== undefined && !(await courseName(tx, org, courseId));

interface Selection {
  name: string;
  ids?: string[];
}
async function selectAudience(
  tx: Transaction,
  org: string,
  audience: Draft['audience'],
): Promise<Selection | UnavailablePeople | 'empty_group' | 'renamed_group' | undefined> {
  if (audience.kind === 'group') {
    return savedGroup(tx, org, audience);
  }
  if (audience.kind === 'people') {
    const { ids } = audience;
    const refused = await checkPeople(tx, org, ids);
    if (refused) {
      return refused === missing ? undefined : refused;
    }
    return { name: ids.length === 1 ? '1 person' : `${ids.length} people`, ids };
  }
  const name = await nameOf(tx, org, audience);
  return name ? { name } : undefined;
}
async function nameOf(tx: Transaction, organisationId: string, audience: Draft['audience']) {
  switch (audience.kind) {
    case 'everyone':
      return 'Everyone';
    case courseKind:
      return courseName(tx, organisationId, audience.id);
    case teamKind: {
      const [team] = await tx
        .select({ name: orgUnits.name })
        .from(orgUnits)
        .where(
          and(
            eq(orgUnits.organisationId, organisationId),
            eq(orgUnits.id, audience.id),
            eq(orgUnits.kind, teamKind),
          ),
        )
        .for(share);
      return team?.name;
    }
  }
}

async function save(tx: Transaction, actor: PeopleActor, draft: Draft, selected: Selection) {
  const { organisationId } = actor;
  const { title, message, audience, courseId, sendAt } = draft;
  const [row] = await tx
    .insert(notifications)
    .values({
      organisationId,
      title,
      message,
      courseId,
      audienceName: selected.name,
      audience: audience.kind,
      teamId: audience.kind === teamKind ? audience.id : null,
      audienceCourseId: audience.kind === courseKind ? audience.id : null,
      sendAt: sendAt ? sql`greatest(now(),${sendAt}::timestamptz)` : undefined,
    })
    .returning({ id: notifications.id });
  if (selected.ids) {
    await tx
      .insert(notificationPeople)
      .values(selected.ids.map((userId) => ({ organisationId, notificationId: row.id, userId })));
  }
  await sendIfDue(tx, organisationId, row.id);
  await recordAudit(tx, actor, { action: created, targetId: row.id, details: { title } });
  return (await listNotifications(tx, organisationId, { limit: 1, id: row.id }))[0];
}

type Outcome =
  | AdminNotificationRow
  | UnavailablePeople
  | typeof forbidden
  | 'limit'
  | typeof missing
  | 'empty_group'
  | 'renamed_group';
export function createNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  draft: Draft,
): Promise<Outcome> {
  return db.transaction(async (tx) => {
    await lockAudience(tx, actor, draft.audience);
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return forbidden;
    }
    const { organisationId } = actor;
    // Cover uploads lock the course before the company.
    const linkMissing = await misses(tx, organisationId, draft.courseId);
    const simple = [teamKind, courseKind].includes(draft.audience.kind);
    const before = simple ? await selectAudience(tx, organisationId, draft.audience) : undefined;
    const limited = await atLimit(tx, organisationId);
    if (!(await stillAllowed(scene))) {
      return forbidden;
    }
    const selected = simple ? before : await selectAudience(tx, organisationId, draft.audience);
    if (!selected) {
      return missing;
    }
    if (typeof selected === 'string' || 'unavailable' in selected) {
      return selected;
    }
    if (linkMissing) {
      return missing;
    }
    if (limited) {
      return 'limit' as const;
    }
    return save(tx, actor, draft, selected);
  });
}

export function deleteNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'deleted' | typeof forbidden | typeof missing> {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return forbidden;
    }
    await holdOpenCompany(tx, actor.organisationId, share);
    if (!(await stillAllowed(scene))) {
      return forbidden;
    }
    const [row] = await tx
      .delete(notifications)
      .where(
        and(
          eq(notifications.organisationId, actor.organisationId),
          eq(notifications.id, id),
          isNull(notifications.sentAt),
        ),
      )
      .returning({ title: notifications.title });
    if (!row) {
      return missing;
    }
    await recordAudit(tx, actor, { action: 'notification.deleted', targetId: id, details: row });
    return 'deleted' as const;
  });
}
