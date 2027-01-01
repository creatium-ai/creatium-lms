import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { messageSettings, notifications } from '../schema.js';
import { type Database } from '../sign-in.js';

interface Settings {
  enabled: boolean;
  version: number;
}
type Change = { status: 'updated'; settings: Settings } | { status: 'conflict' | 'not_allowed' };

const columns = { enabled: messageSettings.enabled, version: messageSettings.version };

/** Off until an admin turns it on. Version 0: nobody has. */
export async function getMessageSettings(
  db: Database,
  organisationId: string,
  lock?: 'share' | 'no key update',
): Promise<Settings> {
  const read = db
    .select(columns)
    .from(messageSettings)
    .where(eq(messageSettings.organisationId, organisationId));
  const [row] = await (lock ? read.for(lock) : read);
  return row ?? { enabled: false, version: 0 };
}

async function save(tx: Transaction, organisationId: string, { enabled, version }: Settings) {
  const next = { enabled, version: version + 1 };
  const same = and(
    eq(messageSettings.organisationId, organisationId),
    eq(messageSettings.version, version),
  );
  const [saved] =
    version === 0
      ? await tx
          .insert(messageSettings)
          .values({ ...next, organisationId })
          .onConflictDoNothing()
          .returning(columns)
      : await tx.update(messageSettings).set(next).where(same).returning(columns);
  return saved as typeof saved | undefined;
}

/** What people wrote is kept while it is off. Only the notices go: they would lead nowhere. */
const dropNotices = (tx: Transaction, organisationId: string) =>
  tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.organisationId, organisationId),
        isNotNull(notifications.conversationId),
      ),
    );

export function updateMessageSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: Settings,
): Promise<Change> {
  return db.transaction(async (tx): Promise<Change> => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    const { organisationId } = actor;
    await holdOpenCompany(tx, organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    const before = await getMessageSettings(tx, organisationId, 'no key update');
    // Asking for what is there already is a retry after a lost answer, whatever version it names.
    if (before.enabled === wanted.enabled) {
      return { status: 'updated', settings: before };
    }
    const settings =
      before.version === wanted.version ? await save(tx, organisationId, wanted) : undefined;
    if (!settings) {
      return { status: 'conflict' };
    }
    if (!settings.enabled) {
      await dropNotices(tx, organisationId);
    }
    await recordAudit(tx, actor, {
      action: settings.enabled ? 'messages.turned_on' : 'messages.turned_off',
      targetId: organisationId,
      details: {},
    });
    return { status: 'updated', settings };
  });
}

/** Whether the company has messages and, apart from that, whether this person turned them off. */
export async function myMessageState(
  db: Database,
  { organisationId, id }: { organisationId: string; id: string },
): Promise<{ enabled: boolean; off: boolean }> {
  const [row] = await db
    .select({
      enabled: messageSettings.enabled,
      off: sql<boolean>`exists (select 1 from message_opt_outs o where o.user_id = ${id}
        and o.organisation_id = ${organisationId})`,
    })
    .from(messageSettings)
    .where(eq(messageSettings.organisationId, organisationId));
  return row ?? { enabled: false, off: false };
}
