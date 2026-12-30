import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { notDeleted } from '../courses/not-deleted.js';
import { openScene } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { auditEvents, courses, notifications, orgUnits } from '../schema.js';
import type { Database } from '../sign-in.js';
import { listNotifications, type AdminNotificationRow } from './read.js';
import { sendIfDue } from './send.js';

export const DAILY_NOTIFICATIONS = 20;
const created = 'notification.created';
const teamKind = 'team';
const courseKind = 'course';
const forbidden = 'not_allowed';
const missing = 'not_found';

interface Draft {
  title: string;
  message: string;
  audience: { kind: 'everyone' } | { kind: typeof teamKind | typeof courseKind; id: string };
  courseId?: string;
  sendAt?: string;
}

// A canceled notification still counts toward the UTC day's limit.
async function atLimit(tx: Transaction, organisationId: string) {
  await holdOpenCompany(tx, organisationId, 'no key update');
  const count = await tx.$count(
    auditEvents,
    and(
      eq(auditEvents.organisationId, organisationId),
      eq(auditEvents.action, created),
      gte(auditEvents.createdAt, sql`date_trunc('day',now(),'UTC')`),
    ),
  );
  return count >= DAILY_NOTIFICATIONS;
}

async function courseName(tx: Transaction, organisationId: string, id: string) {
  const [course] = await tx
    .select({ title: courses.title })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), eq(courses.id, id), notDeleted))
    .for('share');
  return course?.title;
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
        .for('share');
      return team?.name;
    }
  }
}

async function save(tx: Transaction, actor: PeopleActor, draft: Draft, audienceName: string) {
  const { organisationId } = actor;
  const { title, message, audience, courseId, sendAt } = draft;
  const [row] = await tx
    .insert(notifications)
    .values({
      organisationId,
      title,
      message,
      courseId,
      audienceName,
      audience: audience.kind,
      teamId: audience.kind === teamKind ? audience.id : null,
      audienceCourseId: audience.kind === courseKind ? audience.id : null,
      sendAt: sendAt ? sql`greatest(now(),${sendAt}::timestamptz)` : undefined,
    })
    .returning({ id: notifications.id });
  await sendIfDue(tx, organisationId, row.id);
  await recordAudit(tx, actor, { action: created, targetId: row.id, details: { title } });
  return (await listNotifications(tx, organisationId, { limit: 1 }, row.id))[0];
}

export function createNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  draft: Draft,
): Promise<AdminNotificationRow | typeof forbidden | 'limit' | typeof missing> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return forbidden;
    }
    const { organisationId } = actor;
    // Cover uploads lock the course before the company.
    const name = await nameOf(tx, organisationId, draft.audience);
    const linkMissing = draft.courseId && !(await courseName(tx, organisationId, draft.courseId));
    if (await atLimit(tx, organisationId)) {
      return 'limit' as const;
    }
    if (!name || linkMissing) {
      return missing;
    }
    return save(tx, actor, draft, name);
  });
}

export function deleteNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'deleted' | typeof forbidden | typeof missing> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return forbidden;
    }
    await holdOpenCompany(tx, actor.organisationId, 'share');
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
