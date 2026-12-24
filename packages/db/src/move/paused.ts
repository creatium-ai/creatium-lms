import { and, eq, inArray, sql } from 'drizzle-orm';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyMoves as moves, organisations } from '../schema.js';
import { grantsMatch } from '../sign-in-groups.js';
import {
  personIn,
  signInRows,
  type Database,
  type SignedInPerson,
  type WhichOrganisation,
} from '../sign-in.js';
import { endMove, goingOn, holdCompany, recordMove } from './move-out.js';

// A company that is paused for a move lets nobody in. Its admins can still end the move, and
// only that. A company that the operator closed is not paused: nothing here finds it.

export interface PausedMove {
  organisationId: string;
  company: string;
  /** When the company opens again by itself. */
  opensAt: Date;
}

const paused = and(goingOn, sql`${organisations.closedAt} = ${moves.pausedAt}`);

async function pausedAmong(db: Database, organisationIds: string[]): Promise<Set<string>> {
  const found = await db
    .select({ id: organisations.id })
    .from(moves)
    .innerJoin(organisations, eq(organisations.id, moves.organisationId))
    .where(and(inArray(organisations.id, organisationIds), paused));
  return new Set(found.map(({ id }) => id));
}

type Rows = Awaited<ReturnType<typeof signInRows>>;

function chosen(all: Rows, asleep: Rows, which: WhichOrganisation): Rows[number] | undefined {
  const isOne = all.every((row) => row.id === asleep[0]?.id);
  if (which === 'first' || which === 'only') {
    return isOne ? asleep[0] : undefined;
  }
  // `alone` asks for this company, and only when the account has no other.
  if ('alone' in which && which.alone && !isOne) {
    return undefined;
  }
  if ('in' in which) {
    return asleep.find((row) => row.organisationId === which.in);
  }
  return asleep.find((row) => row.organisationId === which.opened) ?? asleep[0];
}

/**
 * Who the account is in a company that is paused for a move. Nothing is written: no first
 * sign-in, and no roles from groups. Someone whose groups changed since is nobody here.
 */
export async function findPersonOfPausedCompany(
  db: Database,
  subject: string,
  groups: string[] = [],
  which: WhichOrganisation = 'only',
): Promise<SignedInPerson | undefined> {
  const all = await signInRows(db, subject);
  if (all.length === 0) {
    return undefined;
  }
  const ids = await pausedAmong(db, [...new Set(all.map((row) => row.organisationId))]);
  const asleep = all.filter((row) => ids.has(row.organisationId) && row.status === 'active');
  const person = chosen(all, asleep, which);
  if (!person) {
    return undefined;
  }
  const rows = asleep.filter((row) => row.id === person.id);
  if (!(await grantsMatch(db, person, groups, rows))) {
    return undefined;
  }
  const found = personIn(all, rows);
  // Another paused one counts too: a request must then say which of them it means.
  const another = asleep.some((row) => row.id !== person.id);
  return found && another ? { ...found, elsewhere: true } : found;
}

export async function readPausedMove(
  db: Database,
  organisationId: string,
  pauseHours: number,
): Promise<PausedMove | undefined> {
  const [found] = await db
    .select({
      organisationId: organisations.id,
      company: organisations.name,
      opensAt: sql`${moves.pausedAt} + make_interval(hours => ${pauseHours}::int)`.mapWith(
        moves.pausedAt,
      ),
    })
    .from(moves)
    .innerJoin(organisations, eq(organisations.id, moves.organisationId))
    .where(and(eq(organisations.id, organisationId), paused));
  return found as PausedMove | undefined;
}

/** Opens the actor's company again and ends its move. The new LMS's key stops working. */
export function cancelPausedMove(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
): Promise<'canceled' | 'nothing' | 'not_allowed'> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    await holdCompany(tx, organisationId);
    const [found] = await tx
      .select({ move: moves })
      .from(moves)
      .innerJoin(organisations, eq(organisations.id, moves.organisationId))
      .where(and(eq(moves.organisationId, organisationId), paused))
      .for('update', { of: moves });
    if (!found) {
      return 'nothing';
    }
    await endMove(tx, found.move);
    await recordMove(tx, actor, 'move_canceled');
    return 'canceled';
  });
}
