import { and, eq, isNotNull } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { communitySettings, notifications } from '../schema.js';
import { type Database } from '../sign-in.js';

export interface CommunitySwitch {
  enabled: boolean;
  version: number;
}
export type SwitchChange =
  { status: 'updated'; settings: CommunitySwitch } | { status: 'conflict' | 'not_allowed' };

const columns = { enabled: communitySettings.enabled, version: communitySettings.version };

/** Off until an admin turns it on. Version 0: nobody has. */
export async function getCommunitySettings(
  db: Database,
  organisationId: string,
  lock?: 'share' | 'no key update',
): Promise<CommunitySwitch> {
  const read = db
    .select(columns)
    .from(communitySettings)
    .where(eq(communitySettings.organisationId, organisationId));
  const [row] = await (lock ? read.for(lock) : read);
  return row ?? { enabled: false, version: 0 };
}

async function save(
  tx: Transaction,
  organisationId: string,
  { enabled, version }: CommunitySwitch,
) {
  const next = { enabled, version: version + 1 };
  const same = and(
    eq(communitySettings.organisationId, organisationId),
    eq(communitySettings.version, version),
  );
  const [saved] =
    version === 0
      ? await tx
          .insert(communitySettings)
          .values({ ...next, organisationId })
          .onConflictDoNothing()
          .returning(columns)
      : await tx.update(communitySettings).set(next).where(same).returning(columns);
  return saved as typeof saved | undefined;
}

/** What people wrote is kept while it is off. Only the notices go: they would lead nowhere. */
const dropNotices = (tx: Transaction, organisationId: string) =>
  tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.organisationId, organisationId),
        isNotNull(notifications.communityPostId),
      ),
    );

export function updateCommunitySettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: CommunitySwitch,
): Promise<SwitchChange> {
  return db.transaction(async (tx): Promise<SwitchChange> => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    const { organisationId } = actor;
    await holdOpenCompany(tx, organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    const before = await getCommunitySettings(tx, organisationId, 'no key update');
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
      action: settings.enabled ? 'community.turned_on' : 'community.turned_off',
      targetId: organisationId,
      details: {},
    });
    return { status: 'updated', settings };
  });
}
