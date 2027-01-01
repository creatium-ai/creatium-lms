import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { connectorSignIns } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';

const SIGN_IN_MINUTES = 10;
const SIGN_IN_TIME = sql`make_interval(mins => ${SIGN_IN_MINUTES})`;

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

export interface BegunSignIn extends StartedSignIn {
  /** When they left, by the clock of the database. Cut to the millisecond, so never too late. */
  beganAt: Date;
}

/** Remembers that a person left for a provider. It replaces their last try at the same one. */
export async function startSignIn(
  db: Database,
  { organisationId, userId }: SignInOwner,
  signIn: StartedSignIn & { stateHash: string },
): Promise<void> {
  const expiresAt = sql`now() + ${SIGN_IN_TIME}`;
  const { provider, ...rest } = signIn;
  await db
    .insert(connectorSignIns)
    .values({ organisationId, userId, provider, ...rest, expiresAt })
    .onConflictDoUpdate({
      target: [connectorSignIns.userId, connectorSignIns.provider],
      set: { ...rest, expiresAt },
    });
}

const oneOf = ({ organisationId, userId }: SignInOwner, stateHash: string) =>
  and(
    eq(connectorSignIns.organisationId, organisationId),
    eq(connectorSignIns.userId, userId),
    eq(connectorSignIns.stateHash, stateHash),
  );

/** One that is still in time, left where it is. Only for the person it belongs to. */
export async function findSignIn(
  db: Database,
  owner: SignInOwner,
  stateHash: string,
): Promise<StartedSignIn | undefined> {
  const [found] = await db
    .select({
      provider: connectorSignIns.provider,
      sealedKey: connectorSignIns.sealedKey,
      sealedWith: connectorSignIns.sealedWith,
      coachesMayUse: connectorSignIns.coachesMayUse,
      readyMadeClientId: connectorSignIns.readyMadeClientId,
    })
    .from(connectorSignIns)
    .where(and(oneOf(owner, stateHash), gt(connectorSignIns.expiresAt, sql`now()`)));
  return found;
}

/** Nobody can use these any more, so what they hold is not kept. */
export async function removeLateSignIns(db: Database): Promise<void> {
  await db.delete(connectorSignIns).where(lte(connectorSignIns.expiresAt, sql`now()`));
}

/**
 * The sign-in a person came back from. It works once, only in time, and only for the person who
 * started it, so nobody can be tricked into finishing a sign-in to somebody else's account.
 */
export async function takeSignIn(
  db: Database,
  owner: SignInOwner,
  stateHash: string,
): Promise<BegunSignIn | undefined> {
  const [taken] = await db
    .delete(connectorSignIns)
    .where(oneOf(owner, stateHash))
    .returning({
      provider: connectorSignIns.provider,
      sealedKey: connectorSignIns.sealedKey,
      sealedWith: connectorSignIns.sealedWith,
      coachesMayUse: connectorSignIns.coachesMayUse,
      readyMadeClientId: connectorSignIns.readyMadeClientId,
      beganAt: sql<Date>`${connectorSignIns.expiresAt} - ${SIGN_IN_TIME}`.mapWith(
        connectorSignIns.expiresAt,
      ),
      inTime: sql<boolean>`${connectorSignIns.expiresAt} > now()`,
    });
  if (!taken?.inTime) {
    return undefined;
  }
  const { inTime: _, ...signIn } = taken;
  return signIn;
}
