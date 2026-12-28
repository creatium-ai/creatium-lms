import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { BY_HAND, insertRole } from '../people/roles.js';
import { organisations, roleAssignments, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { countMovedRows, type MovedCounts } from './count.js';
import { addedTo, holdAdmin, newLms, type Admin } from './new-lms.js';
import { type MovedRow } from './read.js';
import { writeArrivingCompany } from './write.js';

export type MoveInStarted = 'started' | 'not_empty' | 'address_taken';

/**
 * Makes room for a company in an LMS that has only its first admin. The company arrives beside
 * the admin's own empty one, and stays closed until `finishMoveIn`. `address_taken`: a company
 * here, the admin's own or the sample one, already uses the address of the one that moves.
 */
export function startMoveIn(
  db: Database,
  { adminId, company }: { adminId: string; company: MovedRow },
): Promise<MoveInStarted> {
  return db.transaction(async (tx) => {
    const lms = await newLms(tx, adminId);
    if (!lms || lms.others.length > 0) {
      return 'not_empty';
    }
    return (await writeArrivingCompany(tx, company)) ? 'started' : 'address_taken';
  });
}

/** Who the admin was on the old LMS: the person with the same email, if they are an admin there. */
async function sameAdmin(tx: Transaction, organisationId: string, email: string, role: string) {
  const [person] = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(roleAssignments, eq(roleAssignments.userId, users.id))
    .where(
      and(
        eq(users.organisationId, organisationId),
        eq(users.email, email),
        ne(users.status, 'deactivated'),
        eq(roleAssignments.role, role),
        isNull(roleAssignments.orgUnitId),
      ),
    )
    .limit(1);
  return person?.id;
}

export interface MoveInEnd {
  adminId: string;
  organisationId: string;
  /** The role that lets someone manage the whole platform. */
  role: string;
  /** What the old LMS counted. */
  counts: MovedCounts;
  /**
   * Who `checkMoveIn` found the admin to be in the company that arrives. With it nothing is
   * checked again: the old LMS has closed for good by then, so the company has to open.
   */
  personId?: string;
}

/**
 * `not_empty`: something was put in the admin's own company meanwhile, and finishing would delete
 * it. `not_the_admin`: the admin was no admin of the arriving company, so nobody could manage it.
 * `not_arriving`: the company is not here, as after a cancel, or it is open already.
 */
export type MoveInFinished =
  | {
      status: 'finished';
      /** What was put in the admin's own company after the check, and went with it. */
      lost?: MovedCounts;
    }
  | { status: 'not_empty' | 'not_the_admin' | 'not_arriving' }
  | { status: 'incomplete'; tables: string[] };

type NotReady = Exclude<MoveInFinished, { status: 'finished' }>;
export type MoveInChecked = { status: 'ready'; personId: string } | NotReady;

/** Holds the company, so no page is written to it between the counting and the opening. */
async function isArriving(tx: Transaction, organisationId: string): Promise<boolean> {
  const held = await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(eq(organisations.id, organisationId), isNotNull(organisations.closedAt)))
    .for('update');
  return held.length === 1;
}

/** A role that a sign-in group gave goes at the first sign-in here, where there are no groups yet. */
async function keepRole(tx: Transaction, { organisationId, role }: MoveInEnd, userId: string) {
  const actor = { organisationId, id: null, requestId: null };
  if (await insertRole(tx, actor, { userId, role, source: BY_HAND })) {
    await recordAudit(tx, actor, { action: 'role.given', targetId: userId, details: { role } });
  }
}

type Ready = { admin: Admin; personId: string };

async function open(tx: Transaction, { admin, personId }: Ready, end: MoveInEnd) {
  // First: a sign-in account belongs to one person at a time.
  await tx.delete(organisations).where(eq(organisations.id, admin.organisationId));
  await tx
    .update(users)
    .set({ externalId: admin.subject, status: 'active' })
    .where(eq(users.id, personId));
  await keepRole(tx, end, personId);
  await tx
    .update(organisations)
    .set({ closedAt: null })
    .where(eq(organisations.id, end.organisationId));
  // The log of the old LMS came along. From this line on it is about this server.
  const actor = { organisationId: end.organisationId, id: personId, requestId: null };
  const change = { action: 'organisation.moved_here', targetId: end.organisationId } as const;
  await recordAudit(tx, actor, { ...change, details: {} });
}

/** The old LMS is closed for good, so whatever happened here since the check is no reason to stop. */
async function closedThere(
  tx: Transaction,
  end: MoveInEnd,
  personId: string,
): Promise<Ready | NotReady> {
  const admin = await holdAdmin(tx, end.adminId);
  const arriving = await isArriving(tx, end.organisationId);
  return admin && arriving ? { admin, personId } : { status: 'not_arriving' };
}

async function readyToOpen(tx: Transaction, end: MoveInEnd): Promise<Ready | NotReady> {
  const { adminId, organisationId, role, counts } = end;
  // First the admin, whom a cancel at the same moment holds as well: one of the two then waits.
  const lms = await newLms(tx, adminId);
  if (!(await isArriving(tx, organisationId))) {
    return { status: 'not_arriving' };
  }
  if (lms?.others.join() !== organisationId) {
    return { status: 'not_empty' };
  }
  const written = await countMovedRows(tx, organisationId);
  const tables = Object.keys(written).filter((table) => written[table] !== counts[table]);
  if (tables.length > 0) {
    return { status: 'incomplete', tables };
  }
  const personId = await sameAdmin(tx, organisationId, lms.admin.email, role);
  return personId ? { admin: lms.admin, personId } : { status: 'not_the_admin' };
}

/**
 * Opens the company once every row is there. In one step the admin becomes the person they were
 * on the old LMS, and the company they began in goes. Nobody can add anything to that one since the
 * check, but what was on its way at that very moment goes with it, and the answer says so.
 */
export function finishMoveIn(db: Database, end: MoveInEnd): Promise<MoveInFinished> {
  return db.transaction(async (tx) => {
    const { personId } = end;
    const ready = await (personId ? closedThere(tx, end, personId) : readyToOpen(tx, end));
    if ('status' in ready) {
      return ready;
    }
    const lost = await addedTo(tx, ready.admin.organisationId);
    await open(tx, ready, end);
    return { status: 'finished', ...(Object.keys(lost).length > 0 && { lost }) };
  });
}

/**
 * Whether the company opens now, and what goes for it is the admin's own one with nothing in it.
 * Its files may go then. It is only asked in the last step, when `checkMoveIn` found the admin.
 */
export function onlyAnEmptyCompanyGoes(db: Database, end: MoveInEnd): Promise<boolean> {
  return db.transaction(async (tx) => {
    const ready = end.personId ? await closedThere(tx, end, end.personId) : undefined;
    if (!ready || 'status' in ready) {
      return false;
    }
    return Object.keys(await addedTo(tx, ready.admin.organisationId)).length === 0;
  });
}

/**
 * What `finishMoveIn` would answer, without opening anything. It is asked before the old LMS
 * closes for good, because after that the company has to be able to open here.
 */
export function checkMoveIn(db: Database, end: MoveInEnd): Promise<MoveInChecked> {
  return db.transaction(async (tx) => {
    const ready = await readyToOpen(tx, end);
    return 'status' in ready ? ready : { status: 'ready', personId: ready.personId };
  });
}

/** Takes away a company that has not fully arrived. One that is open is never touched. */
export function cancelMoveIn(db: Database, adminId: string): Promise<'canceled' | 'nothing'> {
  return db.transaction(async (tx) => {
    const lms = await newLms(tx, adminId);
    if (lms?.others.length !== 1) {
      return 'nothing';
    }
    const gone = await tx
      .delete(organisations)
      .where(and(eq(organisations.id, lms.others[0]), isNotNull(organisations.closedAt)))
      .returning({ id: organisations.id });
    return gone.length === 1 ? 'canceled' : 'nothing';
  });
}
