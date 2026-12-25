import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { recordAudit, type Transaction } from '../audit.js';
import { BY_HAND, insertRole } from '../people/roles.js';
import { SAMPLE_ORGANISATION_ID } from '../sample-data/ids.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { countMovedRows, countRows, type MovedCounts } from './count.js';
import { LEFT_TABLES } from './left-tables.js';
import { type MovedRow } from './read.js';
import { onlyReadyMade, READY_MADE_TABLES } from './ready-made.js';
import { MOVED_TABLES } from './tables.js';
import { type MovedTable } from './types.js';
import { writeArrivingCompany } from './write.js';

const { organisations, roleAssignments, users } = schema;

/**
 * What a new LMS has once its first admin has signed in, answered the questions of the setup and
 * asked for the company of another LMS.
 */
const OF_A_NEW_LMS: readonly PgTable[] = [
  organisations,
  schema.organisationSetups,
  users,
  roleAssignments,
  schema.learnerActivity,
  schema.auditEvents,
  schema.companyArrivals,
];

const ofCompany = (table: PgTable): boolean =>
  getTableConfig(table).columns.some(({ name }) => name === 'organisation_id');

/** The tables that are empty in an LMS nobody has put anything in, apart from ready-made courses. */
const TO_BE_EMPTY: readonly MovedTable[] = [
  ...MOVED_TABLES.filter(
    ({ table }) => !OF_A_NEW_LMS.includes(table) && !READY_MADE_TABLES.includes(table),
  ),
  ...LEFT_TABLES.filter(
    ({ is, table }) => is === 'stays' && ofCompany(table) && !OF_A_NEW_LMS.includes(table),
  ).map(({ table }) => ({ table, moves: [] })),
];

interface Admin {
  organisationId: string;
  email: string;
  subject: string | null;
}

async function holdAdmin(tx: Transaction, adminId: string) {
  const [admin] = await tx
    .select({
      closedAt: organisations.closedAt,
      organisationId: users.organisationId,
      email: users.email,
      subject: users.externalId,
    })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(eq(users.id, adminId))
    // Until the transaction ends nothing can be added to the company: that needs a key on it.
    .for('update');
  return admin;
}

/** The admin, if they are alone in a company nobody has put anything in. */
async function aloneIn(tx: Transaction, adminId: string): Promise<Admin | undefined> {
  const admin = await holdAdmin(tx, adminId);
  if (!admin || admin.closedAt) {
    return undefined;
  }
  const { organisationId } = admin;
  const people = await tx.$count(users, eq(users.organisationId, organisationId));
  const rows = Object.values(await countRows(tx, TO_BE_EMPTY, organisationId));
  const empty = people === 1 && rows.every((count) => count === 0);
  return empty && (await onlyReadyMade(tx, organisationId)) ? admin : undefined;
}

/** The admin of a new LMS, and which companies there are beside their own empty one. */
export async function newLms(tx: Transaction, adminId: string) {
  const admin = await aloneIn(tx, adminId);
  if (!admin) {
    return undefined;
  }
  const others = await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(
      and(ne(organisations.id, admin.organisationId), ne(organisations.id, SAMPLE_ORGANISATION_ID)),
    );
  return { admin, others: others.map(({ id }) => id) };
}

/** Whether a company can still be brought here: it is asked before a code is used up. */
export const isNewLms = (db: Database, adminId: string): Promise<boolean> =>
  db.transaction(async (tx) => (await newLms(tx, adminId))?.others.length === 0);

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
  | { status: 'finished' }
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
}

/** The old LMS is closed for good, so whatever happened here since the check is no reason to stop. */
async function closedThere(tx: Transaction, end: MoveInEnd, personId: string) {
  const admin = await holdAdmin(tx, end.adminId);
  const arriving = await isArriving(tx, end.organisationId);
  return admin && arriving ? { admin, personId } : ({ status: 'not_arriving' } as const);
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
 * on the old LMS, and the company they began in goes, with whatever was put in it since the check.
 */
export function finishMoveIn(db: Database, end: MoveInEnd): Promise<MoveInFinished> {
  return db.transaction(async (tx) => {
    const { personId } = end;
    const ready = await (personId ? closedThere(tx, end, personId) : readyToOpen(tx, end));
    if ('status' in ready) {
      return ready;
    }
    await open(tx, ready, end);
    return { status: 'finished' };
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
