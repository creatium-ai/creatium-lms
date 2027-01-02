import { and, eq, ne, sql } from 'drizzle-orm';
import { type PersonChange } from '../audit-people.js';
import { type PersonField, type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { faultOf } from '../db-fault.js';
import { movedSince } from '../moved-since.js';
import { users, workDetails } from '../schema.js';
import { type AccountScene, type Step } from './change.js';

export type WorkRefusal =
  /** Nobody is their own direct manager. */
  | 'manager_self'
  /** The one chosen reports to this person, over one or more others. */
  | 'manager_loop'
  /** There is no such person in the company, or they are deactivated. */
  | 'manager_gone'
  /** Someone else gave another since the sender looked. */
  | 'manager_moved'
  | 'start_date_moved';

/** Thrown inside the change of a person, so that nothing of it is saved. */
export class WorkRefused extends Error {
  constructor(readonly reason: WorkRefusal) {
    super(reason);
  }
}

/** Left out: it stays. Null takes it away. */
export interface WorkGiven {
  directManagerId?: string | null;
  startDate?: string | null;
}

interface Of {
  organisationId: string;
  userId: string;
}

/**
 * Held by one change of who reports to whom at a time in a company, to the end of it: two changes
 * that are each fine could together close a loop. Taken after the rows of the people, always.
 */
export const holdManagers = (tx: Transaction, organisationId: string): Promise<unknown> =>
  tx.execute(sql`select pg_advisory_xact_lock(
    hashtextextended('direct_managers:' || ${organisationId}::uuid::text, 0))`);

async function storedOf(tx: Transaction, { userId }: Of): Promise<Required<WorkGiven>> {
  const { directManagerId, startDate } = workDetails;
  const [row] = await tx
    .select({ directManagerId, startDate })
    .from(workDetails)
    .where(eq(workDetails.userId, userId));
  return row ?? { directManagerId: null, startDate: null };
}

const same = (one: string | null, other: string | null): boolean => one === other;

function refuseMoved(stored: Required<WorkGiven>, given: WorkGiven, was: WorkGiven): void {
  const isMoved = (field: keyof WorkGiven): boolean => {
    const at = given[field];
    return at !== undefined && movedSince(same, stored[field], { at, was: was[field] });
  };
  if (isMoved('directManagerId')) {
    throw new WorkRefused('manager_moved');
  }
  if (isMoved('startDate')) {
    throw new WorkRefused('start_date_moved');
  }
}

/** Whoever calls holds `holdManagers`. */
async function requireManager(tx: Transaction, { organisationId, userId }: Of, managerId: string) {
  if (managerId === userId) {
    throw new WorkRefused('manager_self');
  }
  const [manager] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organisationId, organisationId),
        eq(users.id, managerId),
        ne(users.status, 'deactivated'),
      ),
    );
  if (!manager) {
    throw new WorkRefused('manager_gone');
  }
  // `union`, not `union all`: it ends, whatever is stored.
  const over = await rowsOf(
    tx,
    sql`
    with recursive above (id) as (
      select ${managerId}::uuid
      union
      select work.direct_manager_id from work_details work join above on work.user_id = above.id
      where work.direct_manager_id is not null
    )
    select 1 from above where id = ${userId}::uuid`,
  );
  if (over.length > 0) {
    throw new WorkRefused('manager_loop');
  }
}

/**
 * Saves what is given and answers with what is something else by now. Whoever calls holds the row of
 * the person.
 */
export async function writeWork(
  tx: Transaction,
  of: Of,
  given: WorkGiven,
  was: WorkGiven = {},
): Promise<PersonField[]> {
  const stored = await storedOf(tx, of);
  refuseMoved(stored, given, was);
  const { directManagerId = stored.directManagerId, startDate = stored.startDate } = given;
  const changed: PersonField[] = [
    ...(directManagerId === stored.directManagerId ? [] : ['directManager' as const]),
    ...(startDate === stored.startDate ? [] : ['startDate' as const]),
  ];
  if (changed.length === 0) {
    return changed;
  }
  if (directManagerId !== null && changed.includes('directManager')) {
    await holdManagers(tx, of.organisationId);
    await requireManager(tx, of, directManagerId);
  }
  const set = { directManagerId, startDate };
  await tx
    .insert(workDetails)
    .values({ ...of, ...set })
    .onConflictDoUpdate({ target: workDetails.userId, set: { ...set, updatedAt: sql`now()` } });
  return changed;
}

interface Given extends WorkGiven {
  was?: WorkGiven;
}

/** An edit of a person together with their direct manager and start date: one save, one record. */
export const withWork =
  (edit: Step<AccountScene>, { directManagerId, startDate, was }: Given): Step<AccountScene> =>
  async (scene, target) => {
    const edited = await edit(scene, target);
    if (typeof edited === 'string' || (directManagerId === undefined && startDate === undefined)) {
      return edited;
    }
    const { id: userId, organisationId } = target.row;
    const given = { directManagerId, startDate };
    const written = await writeWork(scene.tx, { organisationId, userId }, given, was);
    if (written.length === 0) {
      return edited;
    }
    const { changed = [], ...details } = (edited?.details ?? {}) as Partial<PersonChange>;
    return {
      action: 'person.updated',
      targetId: userId,
      details: { ...details, changed: [...changed, ...written] },
    };
  };

/** Why nothing was saved, also when the one chosen was deleted at this very moment. */
export function workRefusal(err: unknown): WorkRefusal | undefined {
  if (err instanceof WorkRefused) {
    return err.reason;
  }
  const isGone = faultOf(err).constraint === 'work_details_direct_manager_organisation_fk';
  return isGone ? 'manager_gone' : undefined;
}
