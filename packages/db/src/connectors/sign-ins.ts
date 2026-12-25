import { and, eq, sql } from 'drizzle-orm';
import { connectorSignIns } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';

const SIGN_IN_MINUTES = 10;

export interface SignInOwner {
  organisationId: string;
  userId: string;
}

export interface StartedSignIn extends SealedKey {
  provider: string;
  /** They were told that coaches may use what is read, and went on. */
  coachesMayUse: boolean;
  /** The ready-made app they left through; null for the organisation's own. */
  readyMadeClientId: string | null;
}

/** Remembers that a person left for a provider. It replaces their last try at the same one. */
export async function startSignIn(
  db: Database,
  { organisationId, userId }: SignInOwner,
  signIn: StartedSignIn & { stateHash: string },
): Promise<void> {
  const expiresAt = sql`now() + make_interval(mins => ${SIGN_IN_MINUTES})`;
  const { provider, ...rest } = signIn;
  await db
    .insert(connectorSignIns)
    .values({ organisationId, userId, provider, ...rest, expiresAt })
    .onConflictDoUpdate({
      target: [connectorSignIns.userId, connectorSignIns.provider],
      set: { ...rest, expiresAt },
    });
}

/**
 * The sign-in a person came back from. It works once, only in time, and only for the person who
 * started it, so nobody can be tricked into finishing a sign-in to somebody else's account.
 */
export async function takeSignIn(
  db: Database,
  { organisationId, userId }: SignInOwner,
  stateHash: string,
): Promise<StartedSignIn | undefined> {
  const [taken] = await db
    .delete(connectorSignIns)
    .where(
      and(
        eq(connectorSignIns.organisationId, organisationId),
        eq(connectorSignIns.userId, userId),
        eq(connectorSignIns.stateHash, stateHash),
      ),
    )
    .returning({
      provider: connectorSignIns.provider,
      sealedKey: connectorSignIns.sealedKey,
      sealedWith: connectorSignIns.sealedWith,
      coachesMayUse: connectorSignIns.coachesMayUse,
      readyMadeClientId: connectorSignIns.readyMadeClientId,
      inTime: sql<boolean>`${connectorSignIns.expiresAt} > now()`,
    });
  if (!taken?.inTime) {
    return undefined;
  }
  const { inTime: _, ...signIn } = taken;
  return signIn;
}
