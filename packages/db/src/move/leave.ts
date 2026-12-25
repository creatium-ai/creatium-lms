import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyMoves as moves } from '../schema.js';
import { type Database } from '../sign-in.js';
import { endMove, goingOn, recordMove, type Move } from './move-out.js';

export interface MoveOut {
  codeExpiresAt: Date;
  codeExpired: boolean;
  /** When the new LMS used the code. */
  connectedAt: Date | null;
}

const ofCompany = (organisationId: string) =>
  and(eq(moves.organisationId, organisationId), goingOn);

/** The move of the company the caller is in, unless it was canceled. */
export async function readMoveOut(
  db: Database,
  organisationId: string,
): Promise<MoveOut | undefined> {
  const [found] = await db
    .select({
      codeExpiresAt: moves.codeExpiresAt,
      codeExpired: sql<boolean>`${moves.codeExpiresAt} <= now()`,
      connectedAt: moves.connectedAt,
    })
    .from(moves)
    .where(ofCompany(organisationId));
  return found;
}

async function endCurrent(tx: Transaction, organisationId: string): Promise<Move | undefined> {
  const [current] = await tx.select().from(moves).where(ofCompany(organisationId)).for('update');
  if (current) {
    await endMove(tx, current);
  }
  return current;
}

export interface NewCode {
  codeHash: string;
  lifetimeMinutes: number;
}

/**
 * Keeps a new code for the actor's company. An earlier code, and the key a new LMS got for it,
 * stop working. Undefined: the actor may not do this.
 */
export function makeMoveCode(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { codeHash, lifetimeMinutes }: NewCode,
): Promise<{ expiresAt: Date } | undefined> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return undefined;
    }
    await holdOpenCompany(tx, organisationId, 'no key update');
    const before = await endCurrent(tx, organisationId);
    // A code that nobody used is only replaced. With a new LMS there was a move, and it ends here.
    if (before?.connectedAt) {
      await recordMove(tx, actor, 'move_canceled');
    }
    const [made] = await tx
      .insert(moves)
      .values({
        organisationId,
        startedBy: actor.id,
        codeHash,
        codeExpiresAt: sql`now() + make_interval(mins => ${lifetimeMinutes}::int)`,
      })
      .returning({ expiresAt: moves.codeExpiresAt });
    await recordMove(tx, actor, 'move_code_made');
    return made;
  });
}

/** Cancels the move of the actor's company, while the company is still open. */
export function cancelMoveOut(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
): Promise<'canceled' | 'nothing' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    await holdOpenCompany(tx, actor.organisationId, 'no key update');
    if (!(await endCurrent(tx, actor.organisationId))) {
      return 'nothing';
    }
    await recordMove(tx, actor, 'move_canceled');
    return 'canceled';
  });
}
