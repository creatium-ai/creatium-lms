import { and, eq, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { companyArrivals as arrivals, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { newLms } from './new-lms.js';

// How far a company is on its way here. One server at a time copies, and another one takes over
// when it went down. Each step is kept in the same transaction as the rows it wrote.

export type Arrival = typeof arrivals.$inferSelect;
export type NewArrival = Pick<
  typeof arrivals.$inferInsert,
  | 'adminId'
  | 'origin'
  | 'company'
  | 'sealedKey'
  | 'sealedWith'
  | 'counts'
  | 'files'
  | 'bytes'
  | 'organisationId'
>;

/** A server that says nothing for this long has lost the copy to another one. */
const LEASE = sql`clock_timestamp() + interval '1 minute'`;

const of = (organisationId: string) => eq(arrivals.organisationId, organisationId);

export async function readArrival(
  db: Database,
  organisationId: string,
): Promise<Arrival | undefined> {
  const [found] = await db.select().from(arrivals).where(of(organisationId));
  return found;
}

/** Keeps the connection to an old LMS. `not_empty`: this LMS has something in it already. */
export function saveArrival(
  db: Database,
  arrival: NewArrival,
): Promise<'saved' | 'not_empty' | 'already'> {
  return db.transaction(async (tx) => {
    const lms = await newLms(tx, arrival.adminId);
    if (await readArrival(tx, arrival.organisationId)) {
      return 'already';
    }
    if (lms?.admin.organisationId !== arrival.organisationId || lms.others.length > 0) {
      return 'not_empty';
    }
    await tx.insert(arrivals).values(arrival);
    return 'saved';
  });
}

/** Starts the copy, or goes on with one that stopped. False: there is nothing to start. */
export async function startArrival(db: Database, organisationId: string): Promise<boolean> {
  const started = await db
    .update(arrivals)
    .set({
      trouble: null,
      troubleFile: null,
      step: sql`case when ${arrivals.step} = 'connected' then 'copying' else ${arrivals.step} end`,
    })
    .where(and(of(organisationId), or(eq(arrivals.step, 'connected'), isNotNull(arrivals.trouble))))
    .returning({ id: arrivals.organisationId });
  return started.length === 1;
}

/**
 * Gives this server a copy that nobody works on, if there is one. One with trouble waits for the
 * admin, but not when only the opening is left: both LMSs are closed then, so it is tried again.
 */
export async function claimArrival(db: Database, worker: string): Promise<Arrival | undefined> {
  const [claimed] = await db
    .update(arrivals)
    .set({ worker, workerUntil: LEASE })
    .where(
      and(
        ne(arrivals.step, 'connected'),
        or(isNull(arrivals.trouble), eq(arrivals.step, 'opening')),
        or(isNull(arrivals.workerUntil), lt(arrivals.workerUntil, sql`clock_timestamp()`)),
      ),
    )
    .returning();
  return claimed;
}

/** The copy was canceled, or another server does it now. Whatever was being written is undone. */
export class LostArrival extends Error {
  constructor() {
    super('This server no longer copies the company');
    this.name = 'LostArrival';
  }
}

export type ArrivalChanges = Partial<
  Pick<Arrival, 'step' | 'arrivingId' | 'personId' | 'place' | 'counts' | 'files' | 'bytes'>
> & {
  /** Added to what was copied before. */
  rows?: number;
  copied?: number;
};

export interface Worker {
  organisationId: string;
  worker: string;
}

const mine = ({ organisationId, worker }: Worker) =>
  and(of(organisationId), eq(arrivals.worker, worker));

/** Keeps how far this server got, and the copy for another minute. */
export async function keepArrival(
  db: Database | Transaction,
  who: Worker,
  { rows = 0, copied = 0, ...changes }: ArrivalChanges = {},
): Promise<void> {
  const kept = await db
    .update(arrivals)
    .set({
      ...changes,
      copiedRows: sql`${arrivals.copiedRows} + ${rows}`,
      copiedFiles: sql`${arrivals.copiedFiles} + ${copied}`,
      workerUntil: LEASE,
    })
    .where(mine(who))
    .returning({ id: arrivals.organisationId });
  if (kept.length === 0) {
    throw new LostArrival();
  }
}

/** This server stops. With a reason nobody goes on until an admin says so. */
export async function letGoOfArrival(
  db: Database,
  who: Worker,
  trouble: string | null = null,
  troubleFile: string | null = null,
): Promise<void> {
  const free = { worker: null, workerUntil: null };
  await db
    .update(arrivals)
    .set({ ...free, trouble, troubleFile })
    .where(mine(who));
}

/** `too_late`: the old LMS may have closed for good, so this could be the only copy in use. */
export type ArrivalEnded = Arrival | 'nothing' | 'too_late';

/**
 * Holds what a copy, a start and an opening hold, in the same order: the admin's own company, the
 * one that arrives, and then the arrival.
 */
async function holdArrival(tx: Transaction, organisationId: string): Promise<Arrival | undefined> {
  const hold = (id: string) =>
    tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.id, id))
      .for('update');
  await hold(organisationId);
  const arrivingId = (await readArrival(tx, organisationId))?.arrivingId;
  if (arrivingId) {
    await hold(arrivingId);
  }
  const [found] = await tx.select().from(arrivals).where(of(organisationId)).for('update');
  return found;
}

/**
 * Takes away what has arrived so far. Until the old LMS was asked to close for good, it is told
 * afterwards, with what this returns. From then on it has to say first that the move is canceled
 * there: that it does not know the move is not enough, for it may have closed all the same.
 */
export function cancelArrival(
  db: Database,
  organisationId: string,
  { canceledThere = false } = {},
): Promise<ArrivalEnded> {
  return db.transaction(async (tx) => {
    const found = await holdArrival(tx, organisationId);
    if (!found) {
      return 'nothing';
    }
    const early = found.step === 'connected' || found.step === 'copying';
    if (!early && !(canceledThere && found.step === 'finishing')) {
      return 'too_late';
    }
    await tx.delete(arrivals).where(of(organisationId));
    if (found.arrivingId) {
      const arriving = eq(organisations.id, found.arrivingId);
      await tx.delete(organisations).where(and(arriving, isNotNull(organisations.closedAt)));
    }
    return found;
  });
}
