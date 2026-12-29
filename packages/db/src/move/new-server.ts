import { and, eq, gt, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { requireOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyMoves as moves, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { byWorkingKey, companyOfKey, type MoveKey } from './key.js';
import {
  endMove,
  goingOn,
  holdCompany,
  isPausedForMove,
  recordMove,
  type Move,
} from './move-out.js';
import { type NotSent } from './send.js';

// What the new LMS may ask of the old one. It has no person here, only the code and then the key.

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
  await holdCompany(tx, seen.organisationId);
  const [move] = await tx.select().from(moves).where(which).for('update');
  if (!move) {
    return undefined;
  }
  // Looked at only now that both are held: the same request at the same moment may have paused it.
  const paused = await isPausedForMove(tx, seen.organisationId);
  if (!paused) {
    await requireOpenCompany(tx, seen.organisationId);
  }
  return { move, maker, paused };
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

/**
 * Waits for whoever is giving people courses and saw the company open, as a large file does for some
 * seconds: the copy must not begin before that is there. Nothing else is held meanwhile, as some take
 * this lock before the company and others after it. Whoever gets it later sees the company closed.
 */
const letAssignmentsEnd = (db: Database, organisationId: string) =>
  db.execute(sql`select enrolment_rules_lock(${organisationId})`);

/** Closes the company for the copy. Asking again changes nothing, so a lost answer does no harm. */
export async function pauseForMove(
  db: Database,
  key: MoveKey,
  from: FromNewLms,
): Promise<'paused' | 'unknown'> {
  const company = await companyOfKey(db, key);
  const result = company?.paused ? 'paused' : await pause(db, key, from);
  if (company && result === 'paused') {
    await letAssignmentsEnd(db, company.organisationId);
  }
  return result;
}

function pause(db: Database, key: MoveKey, from: FromNewLms): Promise<'paused' | 'unknown'> {
  return db.transaction(async (tx) => {
    const held = await heldMove(tx, byWorkingKey(key), from);
    if (!held) {
      return 'unknown';
    }
    const { move, maker, paused } = held;
    if (paused) {
      return 'paused';
    }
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

/**
 * Finished, and the company is closed since that very moment. Once the operator opened it again,
 * the copy in the new LMS may be outdated, so a later closing or another move counts for nothing.
 * An API from before `finished_at` may have marked the move as canceled afterwards. That changes
 * nothing: the new LMS is still the one in use.
 */
async function closedForGood(tx: Transaction, keyHash: string): Promise<boolean> {
  const [found] = await tx
    .select({ id: moves.id })
    .from(moves)
    .innerJoin(organisations, eq(organisations.id, moves.organisationId))
    .where(and(eq(moves.keyHash, keyHash), eq(organisations.closedAt, moves.finishedAt)));
  return found !== undefined;
}

/**
 * Closes the company for good. The new LMS asks this first and opens only after the yes, so
 * people never work in both. From then on nothing but the operator opens it again. Asking again
 * changes nothing. A key whose time is over can no longer finish: the company may be open.
 */
export async function finishMoveOut(
  db: Database,
  key: MoveKey,
  from: FromNewLms,
): Promise<'finished' | NotSent> {
  return db.transaction(async (tx) => {
    const held = await heldMove(tx, byWorkingKey(key), from);
    if (!held) {
      return (await closedForGood(tx, key.keyHash)) ? 'finished' : 'unknown';
    }
    const { move, maker, paused } = held;
    if (!paused) {
      return 'not_paused';
    }
    // No longer the moment of the pause. An API from before `finished_at` takes this move for one
    // that goes on, and it opens only a company that was closed at that moment. One statement
    // gives both the same moment.
    await tx.execute(sql`with closed as (
        update organisations set closed_at = clock_timestamp()
        where id = ${move.organisationId} returning closed_at
      )
      update company_moves set finished_at = (select closed_at from closed) where id = ${move.id}`);
    await recordMove(tx, maker, 'move_finished');
    return 'finished';
  });
}

/**
 * The new LMS gives up. The company opens again, with everything as it was. Only `canceled` says
 * that the move can never finish, so only then may the new LMS throw its copy away. Asking again
 * says the same, whoever ended the move.
 */
export function cancelMoveByKey(
  db: Database,
  keyHash: string,
  requestId: string,
): Promise<'canceled' | 'finished' | 'unknown'> {
  const its = eq(moves.keyHash, keyHash);
  return db.transaction(async (tx) => {
    const [seen] = await tx.select({ organisationId: moves.organisationId }).from(moves).where(its);
    if (!seen) {
      return 'unknown';
    }
    await holdCompany(tx, seen.organisationId);
    const [move] = await tx.select().from(moves).where(its).for('update');
    if (!move) {
      return 'unknown';
    }
    if (await closedForGood(tx, keyHash)) {
      return 'finished';
    }
    if (move.canceledAt) {
      return 'canceled';
    }
    await endMove(tx, move);
    await recordMove(tx, makerOf(move, requestId), 'move_canceled');
    return 'canceled';
  });
}
