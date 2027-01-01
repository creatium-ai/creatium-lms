import { and, eq, isNull } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene, stillAllowed } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { notifications } from '../schema.js';
import type { Database } from '../sign-in.js';

/** Cancels one that was not sent yet. */
export function deleteNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'deleted' | 'not_allowed' | 'not_found'> {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return 'not_allowed';
    }
    await holdOpenCompany(tx, actor.organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return 'not_allowed';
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
      return 'not_found';
    }
    await recordAudit(tx, actor, { action: 'notification.deleted', targetId: id, details: row });
    return 'deleted' as const;
  });
}
