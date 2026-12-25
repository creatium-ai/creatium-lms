import { and, eq, ne } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { SAMPLE_ORGANISATION_ID } from '../sample-data/ids.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { countRows, type MovedCounts } from './count.js';
import { LEFT_TABLES } from './left-tables.js';
import { onlyReadyMade, READY_MADE_TABLES } from './ready-made.js';
import { MOVED_TABLES } from './tables.js';
import { type MovedTable } from './types.js';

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
  // What is left of a trial package that was deleted. It is cleaned up a little later.
  schema.packageLeftovers,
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

export interface Admin {
  organisationId: string;
  email: string;
  subject: string | null;
}

export async function holdAdmin(tx: Transaction, adminId: string) {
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

/** What is in the company beside its admin and what the install gave it: how many, by table. */
export async function addedTo(tx: Transaction, organisationId: string): Promise<MovedCounts> {
  const people = await tx.$count(users, eq(users.organisationId, organisationId));
  const added = {
    ...(await countRows(tx, TO_BE_EMPTY, organisationId)),
    users: people - 1,
    changed_content: (await onlyReadyMade(tx, organisationId)) ? 0 : 1,
  };
  return Object.fromEntries(Object.entries(added).filter(([, count]) => count > 0));
}

/** The admin, if they are alone in a company nobody has put anything in. */
async function aloneIn(tx: Transaction, adminId: string): Promise<Admin | undefined> {
  const admin = await holdAdmin(tx, adminId);
  if (!admin || admin.closedAt) {
    return undefined;
  }
  const added = await addedTo(tx, admin.organisationId);
  return Object.keys(added).length === 0 ? admin : undefined;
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
