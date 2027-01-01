import { and, eq, sql } from 'drizzle-orm';
import { type PersonField, type Transaction } from '../audit.js';
import { users } from '../schema.js';
import { isOneOf } from './import-here.js';
import { inLoops } from './work-loops.js';
import { directManagerLinks } from './work-read.js';
import { holdManagers } from './work-write.js';

/** Somebody who is here, or whom the same file adds and who has no id until then. */
export type ManagerGiven = { id: string } | { email: string };

/** What a file gives someone. What is left out stays as it is. */
export interface ImportedWork {
  manager?: ManagerGiven;
  startDate?: string;
}

interface Holder {
  id: string;
  work?: ImportedWork;
}

/** Thrown when what the file asks for would by now close a loop: someone else was quicker. */
export class WorkMoved extends Error {}

/** Which of these parts of each person are something else by now. */
export type WorkWritten = ReadonlyMap<string, PersonField[]>;

async function idsAt(tx: Transaction, organisationId: string, emails: readonly string[]) {
  const rows =
    emails.length === 0
      ? []
      : await tx
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(and(eq(users.organisationId, organisationId), isOneOf(users.email, emails)));
  return new Map(rows.map(({ id, email }) => [email, id]));
}

const fieldsOf = (managerId: string | undefined, { startDate }: ImportedWork): PersonField[] => [
  ...(managerId ? ['directManager' as const] : []),
  ...(startDate ? ['startDate' as const] : []),
];

/**
 * Writes the direct managers and start dates of a file, for people who are held, once everyone it
 * adds is here. So a manager can stand further down in the file. One of them for whom there was no
 * place in the company is nobody's manager.
 */
export async function giveWork(
  tx: Transaction,
  organisationId: string,
  people: readonly Holder[],
): Promise<WorkWritten> {
  const given = people.flatMap(({ id, work }) => (work ? [{ id, work }] : []));
  if (given.length === 0) {
    return new Map();
  }
  const emails = given.flatMap(({ work: { manager } }) =>
    manager && 'email' in manager ? [manager.email] : [],
  );
  const ids = await idsAt(tx, organisationId, emails);
  const idOf = (manager?: ManagerGiven): string | undefined =>
    manager && ('id' in manager ? manager.id : ids.get(manager.email));
  const rows = given.map(({ id, work }) => ({ id, managerId: idOf(work.manager), work }));
  const managed = rows.filter(({ managerId }) => managerId !== undefined);
  if (managed.length > 0) {
    await holdManagers(tx, organisationId);
  }
  const values = rows.map(({ id, managerId, work }) => ({ id, managerId, day: work.startDate }));
  await tx.execute(sql`
    insert into work_details as old (user_id, organisation_id, direct_manager_id, start_date)
    select given."id", ${organisationId}::uuid, given."managerId", given."day"
    from jsonb_to_recordset(${JSON.stringify(values)}::jsonb)
      as given ("id" uuid, "managerId" uuid, "day" date)
    on conflict (user_id) do update set
      direct_manager_id = coalesce(excluded.direct_manager_id, old.direct_manager_id),
      start_date = coalesce(excluded.start_date, old.start_date), updated_at = now()`);
  const loops = managed.length > 0 ? inLoops(await directManagerLinks(tx, organisationId)) : null;
  if (loops && managed.some(({ id }) => loops.has(id))) {
    throw new WorkMoved();
  }
  return new Map(rows.map(({ id, managerId, work }) => [id, fieldsOf(managerId, work)]));
}
