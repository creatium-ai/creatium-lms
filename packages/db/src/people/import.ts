import { eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditEvent, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { CompanyLimitError } from '../company-limits.js';
import { lockedPeopleCapacity } from './capacity.js';
import { type OwnValueRow } from '../own-fields/value.js';
import { faultOf, FOREIGN_KEY_VIOLATION } from '../db-fault.js';
import { orgUnitMembers, orgUnits, roleAssignments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { mayImport, type ImportRules } from './import-allowed.js';
import {
  changeRecords,
  endInvites,
  leaveTeams,
  renamePeople,
  updated,
  type ImportedChange,
  type OwnFieldsWritten,
} from './import-changes.js';
import { takenEmails } from './import-here.js';
import { giveOwnValues, refusalOfValues } from './import-own-values.js';
import { giveWork, WorkMoved, type ImportedWork, type WorkWritten } from './import-work.js';
import { recordPendingImportCodes } from './pending-import-codes.js';
import { type PeopleActor } from './types.js';
import { workRefusal } from './work-write.js';

export interface UnitName {
  id: string;
  name: string;
  parentId: string | null;
}

/** Every unit of the organisation by name, to find those a file names. */
export const listUnitNames = (db: Database, organisationId: string): Promise<UnitName[]> =>
  db
    .select({ id: orgUnits.id, name: orgUnits.name, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.organisationId, organisationId));

export interface ImportedPerson {
  email: string;
  displayName: string | null;
  /** A role across the organisation. */
  role?: string;
  unitId?: string;
  /** What they have in the company's own fields, each field once. */
  ownFields?: readonly OwnValueRow[];
  work?: ImportedWork;
}

export interface AddedPerson extends ImportedPerson {
  id: string;
}

/**
 * `gone`: a team, an own field or a choice was deleted since it was looked up. `busy`: another
 * request is changing the same people. `changed_since`: someone to change is no longer as they were
 * when that was worked out, or a text that nobody else can have is taken by now. After any of them
 * nothing was written.
 */
export type ImportRefusal =
  'not_allowed' | 'above_actor' | 'role_above_actor' | 'changed_since' | 'gone' | 'busy';
export type ImportOutcome =
  | { ok: true; added: AddedPerson[]; changed: number; peopleLimit?: number; overLimit?: number }
  | { ok: false; refused: ImportRefusal };

// In email order, so two imports of the same people wait for each other and cannot deadlock.
async function addPeople(
  tx: Transaction,
  organisationId: string,
  people: readonly ImportedPerson[],
): Promise<AddedPerson[]> {
  const given = JSON.stringify(people.map(({ email, displayName }) => ({ email, displayName })));
  const { rows } = (await tx.execute(sql`
    insert into users (organisation_id, email, display_name)
    select ${organisationId}::uuid, given."email", given."displayName"
    from jsonb_to_recordset(${given}::jsonb) as given ("email" text, "displayName" text)
    order by given."email"
    on conflict do nothing
    returning id::text as "id", email as "email"`)) as unknown as {
    rows: { id: string; email: string }[];
  };
  const ids = new Map(rows.map(({ id, email }) => [email, id]));
  return people.flatMap((person) => {
    const id = ids.get(person.email);
    return id === undefined ? [] : [{ ...person, id }];
  });
}

type Placed = Pick<AddedPerson, 'id' | 'role' | 'unitId'>;

const idsWith = (placed: readonly Placed[], what: 'role' | 'unitId'): string =>
  JSON.stringify(
    placed.filter((person) => person[what]).map((person) => ({ id: person.id, is: person[what] })),
  );

// One statement each: the rules that enrol people run once for it, not once for every person.
async function placePeople(tx: Transaction, organisationId: string, placed: readonly Placed[]) {
  await tx.execute(sql`
    insert into ${orgUnitMembers} (organisation_id, org_unit_id, user_id)
    select ${organisationId}::uuid, given."is", given."id"
    from jsonb_to_recordset(${idsWith(placed, 'unitId')}::jsonb) as given ("id" uuid, "is" uuid)`);
  await tx.execute(sql`
    insert into ${roleAssignments} (organisation_id, user_id, role)
    select ${organisationId}::uuid, given."id", given."is"
    from jsonb_to_recordset(${idsWith(placed, 'role')}::jsonb) as given ("id" uuid, "is" text)`);
}

// The records adding each person by hand leaves.
const recordsOf =
  (own: OwnFieldsWritten, work: WorkWritten) =>
  ({ id, role, unitId }: AddedPerson): AuditEvent[] => [
    { action: 'person.created', targetId: id, details: {} },
    ...updated(id, work.get(id) ?? [], own.get(id)),
    ...(role ? [{ action: 'role.given', targetId: id, details: { role } } as const] : []),
    ...(unitId
      ? [{ action: 'unit.member_added', targetId: id, details: { unitId } } as const]
      : []),
  ];

// Keep the file order when only some people fit. An address taken since the preview
// or since the first check of this request must not use up a place or count as refused.
async function fitPeople(
  tx: Transaction,
  organisationId: string,
  people: readonly ImportedPerson[],
  skipRefused: boolean,
) {
  const room = await lockedPeopleCapacity(tx, organisationId);
  if (!room || people.length <= room.remaining) {
    return { people };
  }
  const taken = await takenEmails(
    tx,
    organisationId,
    people.map(({ email }) => email),
  );
  const fresh = people.filter(({ email }) => !taken.has(email));
  const overLimit = fresh.length - room.remaining;
  if (overLimit <= 0) {
    return { people: fresh };
  }
  if (!skipRefused) {
    throw new CompanyLimitError('people', room.limit, overLimit);
  }
  return { people: fresh.slice(0, room.remaining), peopleLimit: room.limit, overLimit };
}

interface ImportBatch {
  people: readonly ImportedPerson[];
  /** What becomes of those who are here. All of it, or nothing is written at all. */
  changes?: readonly ImportedChange[];
  existing: number;
  skipRefused?: boolean;
  /** Records pending setup only for new people whose roles pass this policy. */
  needsCode?: (role: string) => boolean;
}

interface Written {
  added: readonly AddedPerson[];
  changes: readonly ImportedChange[];
  existing: number;
}

/** Everything the file asks for that is still to be written, once nothing is in its way. */
async function write(tx: Transaction, actor: PeopleActor, { added, changes, existing }: Written) {
  if (added.length + changes.length === 0) {
    return;
  }
  await renamePeople(tx, changes);
  const here = changes.map(({ before, role, unitId }) => ({ id: before.id, role, unitId }));
  await placePeople(tx, actor.organisationId, [...added, ...here]);
  await leaveTeams(tx, actor.organisationId, changes);
  const ended = await endInvites(tx, changes);
  const owners = changes.map(({ before, ownFields, work }) => ({
    id: before.id,
    ownFields,
    work,
  }));
  const own = await giveOwnValues(tx, actor.organisationId, [...added, ...owners]);
  const work = await giveWork(tx, actor.organisationId, [...added, ...owners]);
  const details = {
    added: String(added.length),
    ...(changes.length > 0 && { updated: String(changes.length) }),
    existing: String(existing),
  };
  await recordAudit(tx, actor, [
    { action: 'person.imported', targetId: actor.organisationId, details },
    ...added.flatMap(recordsOf(own, work)),
    ...changes.flatMap(changeRecords(ended, own, work)),
  ]);
}

async function importAll(
  tx: Transaction,
  actor: PeopleActor,
  rules: ImportRules,
  { people, changes = [], existing, skipRefused = false, needsCode }: ImportBatch,
): Promise<ImportOutcome> {
  const { organisationId } = actor;
  const refused = await mayImport(tx, actor, rules, { people, changes });
  if (refused) {
    return { ok: false, refused };
  }
  const { people: fitting, ...skipped } = await fitPeople(tx, organisationId, people, skipRefused);
  const added = fitting.length ? await addPeople(tx, organisationId, fitting) : [];
  const here = existing + people.length - added.length - (skipped.overLimit ?? 0);
  await write(tx, actor, { added, changes, existing: here });
  if (needsCode) {
    const pending = added.flatMap(({ id, role }) => (role && needsCode(role) ? [id] : []));
    await recordPendingImportCodes(tx, organisationId, pending);
  }
  return { ok: true, added, changed: changes.length, ...skipped };
}

/**
 * Adds these people and makes these changes, all in one transaction. Someone new to the file who
 * is here by now is left as they are: a second import of the same people adds nobody. `existing`
 * is how many the file held besides, for the record.
 */
export async function importPeople(
  db: Database,
  actor: PeopleActor,
  rules: ImportRules,
  batch: ImportBatch,
): Promise<ImportOutcome> {
  try {
    return await changeByHand(db, (tx) => importAll(tx, actor, rules, batch));
  } catch (err) {
    if (isBusy(err)) {
      return { ok: false, refused: 'busy' };
    }
    const isMoved = err instanceof WorkMoved || workRefusal(err) !== undefined;
    const refused = isMoved ? 'changed_since' : refusalOfValues(err);
    if (refused) {
      return { ok: false, refused };
    }
    if (faultOf(err).code === FOREIGN_KEY_VIOLATION) {
      return { ok: false, refused: 'gone' };
    }
    throw err;
  }
}
