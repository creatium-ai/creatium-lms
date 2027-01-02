import { and, eq } from 'drizzle-orm';
import { aiKeyMoved } from './ai-provider.js';
import { type MeetingServerField } from './audit-meeting-server.js';
import { recordAudit, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { type SealedKey } from './connectors/connections.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { meetingServers, organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

export type MeetingServerRow = typeof meetingServers.$inferSelect;

const ofOrganisation = (organisationId: string) =>
  eq(meetingServers.organisationId, organisationId);

/** What an admin may know of the server. The sealed secret is left out on purpose. */
export async function meetingServerSummary(db: Database, organisationId: string) {
  const { provider, address, sealedWith, changedAt } = meetingServers;
  const [row] = await db
    .select({
      ...{ provider, address, sealedWith, changedAt },
      changedByName: users.displayName,
      changedByEmail: users.email,
    })
    .from(meetingServers)
    .leftJoin(
      users,
      and(
        eq(users.id, meetingServers.changedBy),
        eq(users.organisationId, meetingServers.organisationId),
      ),
    )
    .where(ofOrganisation(organisationId));
  return row as typeof row | undefined;
}

/** With the sealed secret. Only a call to the server reads it. */
export async function findMeetingServer(
  db: Database,
  organisationId: string,
): Promise<MeetingServerRow | undefined> {
  const [row] = await db.select().from(meetingServers).where(ofOrganisation(organisationId));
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

export interface NewMeetingServer extends Pick<MeetingServerRow, 'provider' | 'address'> {
  /** Left out to keep the saved secret. */
  key?: SealedKey;
  /** When it was last changed, as the sender saw it: null for no server. Undefined: not said. */
  seenChangedAt?: Date | null;
}

function changesIn(before: MeetingServerRow | undefined, wanted: NewMeetingServer) {
  const isMoved = before?.address !== wanted.address || before.provider !== wanted.provider;
  const changed: MeetingServerField[] = isMoved ? ['address'] : [];
  return wanted.key ? [...changed, 'secret' as const] : changed;
}

const upsert = (
  tx: Transaction,
  actor: PeopleActor,
  wanted: Omit<MeetingServerRow, 'changedAt' | 'changedBy'>,
) => {
  const values = { ...wanted, changedAt: new Date(), changedBy: actor.id };
  return tx
    .insert(meetingServers)
    .values(values)
    .onConflictDoUpdate({ target: meetingServers.organisationId, set: values });
};

/**
 * Saves the one meeting server of the organisation. A saved secret is only ever used at the address
 * it was saved with, so another address needs the secret again.
 */
export function saveMeetingServer(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: NewMeetingServer,
): Promise<'saved' | 'not_allowed' | 'moved' | 'key_needed'> {
  return db.transaction(async (tx) => {
    if (!(await begin(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    const before = await findMeetingServer(tx, organisationId);
    const changed = changesIn(before, wanted);
    if (changed.length === 0) {
      return 'saved';
    }
    if (aiKeyMoved(before, wanted.seenChangedAt)) {
      return 'moved';
    }
    if (!wanted.key) {
      return 'key_needed';
    }
    const { provider, address, key } = wanted;
    const { sealedKey, sealedWith } = key;
    await upsert(tx, actor, { organisationId, provider, address, sealedKey, sealedWith });
    await recordAudit(tx, actor, {
      action: 'meeting_server.saved',
      targetId: organisationId,
      details: { changed },
    });
    return 'saved';
  });
}

/** Dates in its room stay, and nobody can go in until the company has a server again. */
export function removeMeetingServer(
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
    const row = await findMeetingServer(tx, organisationId);
    if (!row) {
      return 'not_found';
    }
    if (aiKeyMoved(row, seenChangedAt)) {
      return 'moved';
    }
    await tx.delete(meetingServers).where(ofOrganisation(organisationId));
    await recordAudit(tx, actor, {
      action: 'meeting_server.removed',
      targetId: organisationId,
      details: {},
    });
    return 'done';
  });
}

/** Every meeting server on the install, for sealing again when the install key changes. */
export const allMeetingServers = (db: Database): Promise<MeetingServerRow[]> =>
  db.select().from(meetingServers).where(openOrganisation(meetingServers.organisationId));

/** Stores the same secret sealed again, unless it was replaced meanwhile. */
export async function resealMeetingServer(
  db: Database,
  before: MeetingServerRow,
  { sealedKey, sealedWith }: SealedKey,
): Promise<void> {
  await db
    .update(meetingServers)
    .set({ sealedKey, sealedWith })
    .where(
      and(
        ofOrganisation(before.organisationId),
        eq(meetingServers.sealedKey, before.sealedKey),
        openOrganisation(meetingServers.organisationId),
      ),
    );
}
