import { and, eq } from 'drizzle-orm';
import { aiKeyMoved } from './ai-provider.js';
import { recordAudit, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { type SealedKey } from './connectors/connections.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { creatiumKeys, organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

type Row = typeof creatiumKeys.$inferSelect;
export interface NewCreatiumKey {
  key: SealedKey & { lastFour: string };
  /** When the key was last changed, as the sender saw it: null for no key. Undefined: not said. */
  seenChangedAt?: Date | null;
}

const ofOrganisation = (organisationId: string) => eq(creatiumKeys.organisationId, organisationId);

/** What an admin may know of the key. The sealed key is left out on purpose. */
export async function creatiumKeySummary(db: Database, organisationId: string) {
  const { lastFour, sealedWith, changedAt } = creatiumKeys;
  const [row] = await db
    .select({
      ...{ lastFour, sealedWith, changedAt },
      changedByName: users.displayName,
      changedByEmail: users.email,
    })
    .from(creatiumKeys)
    .leftJoin(
      users,
      and(
        eq(users.id, creatiumKeys.changedBy),
        eq(users.organisationId, creatiumKeys.organisationId),
      ),
    )
    .where(ofOrganisation(organisationId));
  return row as typeof row | undefined;
}

/** The sealed key. Only a call to Creatium reads it. */
export async function findCreatiumKey(
  db: Database,
  organisationId: string,
): Promise<Row | undefined> {
  const [row] = await db.select().from(creatiumKeys).where(ofOrganisation(organisationId));
  return row;
}

/** Opens the change: undefined when the actor may not make it. One change at a time. */
async function begin(tx: Transaction, actor: PeopleActor, policy: PeoplePolicy) {
  await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(eq(organisations.id, actor.organisationId))
    .for('no key update');
  return openScene(tx, actor, policy);
}

export function saveCreatiumKey(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { key, seenChangedAt }: NewCreatiumKey,
): Promise<'saved' | 'not_allowed' | 'moved'> {
  return db.transaction(async (tx) => {
    if (!(await begin(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    if (aiKeyMoved(await findCreatiumKey(tx, organisationId), seenChangedAt)) {
      return 'moved';
    }
    const values = { ...key, changedAt: new Date(), changedBy: actor.id };
    await tx
      .insert(creatiumKeys)
      .values({ ...values, organisationId })
      .onConflictDoUpdate({ target: creatiumKeys.organisationId, set: values });
    await recordAudit(tx, actor, {
      action: 'creatium.key_saved',
      targetId: organisationId,
      details: {},
    });
    return 'saved';
  });
}

export function removeCreatiumKey(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  seenChangedAt?: Date | null,
): Promise<'done' | 'not_allowed' | 'not_found' | 'moved'> {
  return db.transaction(async (tx) => {
    if (!(await begin(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    const row = await findCreatiumKey(tx, organisationId);
    if (!row) {
      return 'not_found';
    }
    if (aiKeyMoved(row, seenChangedAt)) {
      return 'moved';
    }
    await tx.delete(creatiumKeys).where(ofOrganisation(organisationId));
    await recordAudit(tx, actor, {
      action: 'creatium.key_removed',
      targetId: organisationId,
      details: {},
    });
    return 'done';
  });
}

/** Every Creatium key on the install, for sealing again when the install key changes. */
export const allCreatiumKeys = (db: Database): Promise<Row[]> =>
  db.select().from(creatiumKeys).where(openOrganisation(creatiumKeys.organisationId));

/** Stores the same key sealed again, unless it was replaced meanwhile. */
export async function resealCreatiumKey(
  db: Database,
  before: Row,
  { sealedKey, sealedWith }: SealedKey,
): Promise<void> {
  await db
    .update(creatiumKeys)
    .set({ sealedKey, sealedWith })
    .where(
      and(
        ofOrganisation(before.organisationId),
        eq(creatiumKeys.sealedKey, before.sealedKey),
        openOrganisation(creatiumKeys.organisationId),
      ),
    );
}
