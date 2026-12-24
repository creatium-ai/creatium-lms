import { and, eq, gt, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyMoves as moves, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { endMove, goingOn, recordMove, type Move } from './move-out.js';

// What the new LMS may ask of the old one. It has no person here, only the code and then the key.

/** Only once the code was used: before that there is no key. */
const byKey = (keyHash: string) => and(eq(moves.keyHash, keyHash), goingOn);

const makerOf = (move: Move, requestId: string): PeopleActor => ({
  id: move.startedBy,
  organisationId: move.organisationId,
  requestId,
});

interface FromNewLms {
  requestId: string;
  policy: PeoplePolicy;
}

/**
 * The move a code or key belongs to, held with its company, as long as the admin who made the
 * code may still do so. The company is held before the move, like everywhere else.
 */
async function heldMove(
  tx: Transaction,
  which: SQL | undefined,
  { requestId, policy }: FromNewLms,
) {
  const [seen] = await tx.select().from(moves).where(which);
  if (!seen) {
    return undefined;
  }
  const maker = makerOf(seen, requestId);
  if (!(await openScene(tx, maker, policy))) {
    return undefined;
  }
  await holdOpenCompany(tx, seen.organisationId, 'no key update');
  const [move] = await tx.select().from(moves).where(which).for('update');
  return move && { move, maker };
}

/** Trades a code for a key. It works once, so of two that try the second gets nothing. */
export function connectMove(
  db: Database,
  { codeHash, keyHash }: { codeHash: string; keyHash: string },
  from: FromNewLms,
): Promise<{ company: string } | undefined> {
  const unused = and(
    eq(moves.codeHash, codeHash),
    goingOn,
    isNull(moves.connectedAt),
    gt(moves.codeExpiresAt, sql`clock_timestamp()`),
  );
  return db.transaction(async (tx) => {
    const held = await heldMove(tx, unused, from);
    if (!held) {
      return undefined;
    }
    const { move, maker } = held;
    await tx
      .update(moves)
      .set({ keyHash, connectedAt: sql`clock_timestamp()` })
      .where(eq(moves.id, move.id));
    await recordMove(tx, maker, 'move_connected');
    const [company] = await tx
      .select({ company: organisations.name })
      .from(organisations)
      .where(eq(organisations.id, move.organisationId));
    return company;
  });
}

const isPaused = async (db: Database, keyHash: string): Promise<boolean> => {
  const paused = and(
    byKey(keyHash),
    isNotNull(moves.pausedAt),
    sql`exists (select 1 from ${organisations} o
      where o.id = ${moves.organisationId} and o.closed_at = ${moves.pausedAt})`,
  );
  return (await db.$count(moves, paused)) > 0;
};

/** Closes the company for the copy. Asking again changes nothing, so a lost answer does no harm. */
export async function pauseForMove(
  db: Database,
  keyHash: string,
  from: FromNewLms,
): Promise<'paused' | 'unknown'> {
  if (await isPaused(db, keyHash)) {
    return 'paused';
  }
  return db.transaction(async (tx) => {
    const held = await heldMove(tx, byKey(keyHash), from);
    if (!held) {
      return 'unknown';
    }
    const { move, maker } = held;
    // One statement gives both the same moment.
    await tx.execute(sql`with closed as (
        update organisations set closed_at = clock_timestamp()
        where id = ${move.organisationId} returning closed_at
      )
      update company_moves set paused_at = (select closed_at from closed) where id = ${move.id}`);
    await recordMove(tx, maker, 'move_paused');
    return 'paused';
  });
}

/** The new LMS gives up. The company opens again, with everything as it was. */
export function cancelMoveByKey(
  db: Database,
  keyHash: string,
  requestId: string,
): Promise<'canceled' | 'unknown'> {
  return db.transaction(async (tx) => {
    const [seen] = await tx
      .select({ organisationId: moves.organisationId })
      .from(moves)
      .where(byKey(keyHash));
    if (!seen) {
      return 'unknown';
    }
    await tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.id, seen.organisationId))
      .for('no key update');
    const [move] = await tx.select().from(moves).where(byKey(keyHash)).for('update');
    if (!move) {
      return 'unknown';
    }
    await endMove(tx, move);
    await recordMove(tx, makerOf(move, requestId), 'move_canceled');
    return 'canceled';
  });
}
