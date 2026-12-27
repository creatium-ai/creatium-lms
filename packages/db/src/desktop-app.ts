import { eq } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { organisations } from './schema.js';
import type { Database } from './sign-in.js';

export async function showDesktopApp(
  db: Database,
  actor: AuditActor,
  visible: boolean,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    await tx
      .update(organisations)
      .set({ desktopApp: visible })
      .where(eq(organisations.id, organisationId));
    await recordAudit(tx, actor, {
      action: 'brand.desktop_changed',
      targetId: organisationId,
      details: {},
    });
  });
}
