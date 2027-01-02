import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorSignIns } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';
import { revoking } from './ended-keys.js';
import { finishSignIn } from './finish-marker.js';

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

/**
 * The sign-in a person came back from. It works once, only in time, and only for the person who
 * started it, so nobody can be tricked into finishing a sign-in to somebody else's account.
 */
export async function takeSignIn(
  db: Database,
  { organisationId, userId }: SignInOwner,
  stateHash: string,
  finishId: string,
): Promise<BegunSignIn | undefined> {
  const table = connectorSignIns;
  const matches = and(
    eq(table.organisationId, organisationId),
    eq(table.userId, userId),
    eq(table.stateHash, stateHash),
    ne(table.sealedKey, ''),
    sql`${table.expiresAt} > clock_timestamp()`,
  );
  return db.transaction(async (tx) => {
    const [attempt] = await tx.select({ provider: table.provider }).from(table).where(matches);
    if (!attempt || (await revoking(tx, { organisationId, userId }, attempt.provider))) {
      return undefined;
    }
    const [taken] = await tx
      .select({
        provider: table.provider,
        sealedKey: table.sealedKey,
        sealedWith: table.sealedWith,
        coachesMayUse: table.coachesMayUse,
        readyMadeClientId: table.readyMadeClientId,
        beganAt: sql<Date>`${table.expiresAt} - ${SIGN_IN_TIME}`.mapWith(table.expiresAt),
      })
      .from(table)
      .where(matches)
      .for('update');
    return taken && (await markFinished(tx, matches, finishId)) ? taken : undefined;
  });
}

/** The original browser state is gone. Retain only a server-side finish marker. */
async function markFinished(tx: Transaction, matches: SQL | undefined, finishId: string) {
  const table = connectorSignIns;
  const [marked] = await tx
    .update(table)
    .set({ stateHash: finishId, sealedKey: '', sealedWith: '' })
    .where(matches)
    .returning({ stateHash: table.stateHash });
  return Boolean(marked);
}

/** Check the grant family before accepting a provider response. */
export async function finishRefusal(
  tx: Transaction,
  person: SignInOwner,
  provider: string,
  finishId: string | undefined,
) {
  if (await revoking(tx, person, provider)) {
    return 'revoking' as const;
  }
  if (finishId && !(await finishSignIn(tx, person, finishId, true))) {
    return 'invalidated' as const;
  }
  return undefined;
}
