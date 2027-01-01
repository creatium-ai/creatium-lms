import { and, asc, eq, sql } from 'drizzle-orm';
import { type AuditEvent, type PersonField, type Transaction } from '../audit.js';
import { MANUAL } from '../held-by-hand.js';
import { isLive } from '../invites/end.js';
import { orgUnitMembers, personInvites, users } from '../schema.js';
import { roleNames, type Scene } from './change.js';
import { hasIdOf, isOneOf, peopleById, type PersonHere } from './import-here.js';
import { type OwnValueChange } from './import-own-values.js';
import { type ImportedWork, type WorkWritten } from './import-work.js';
import { type PeopleActor, type PeoplePolicy } from './types.js';

/** What a file changes about someone who is here. What is left out stays as it is. */
export interface ImportedChange {
  /** The person as they were when the change was worked out. */
  before: PersonHere;
  /** Takes the place of the name they have. */
  displayName?: string;
  /** Given next to the roles they have. */
  role?: string;
  /** Takes the place of the one team they have, if any, which was given by hand. */
  unitId?: string;
  /** Takes the place of what they have in these of the company's own fields. */
  ownFields?: readonly OwnValueChange[];
  /** Takes the place of the direct manager and the start date they have. */
  work?: ImportedWork;
}

/** Which of the company's own fields are something else by now, by person. */
export type OwnFieldsWritten = ReadonlyMap<string, readonly string[]>;

/**
 * Locks the caller and everyone the file changes, in the order every other change takes them, so
 * nobody else changes them until this one is saved. Then the teams of those it moves: taking
 * someone out by hand locks their place first and the rules that enrol people after it.
 */
export async function lockChanged(
  tx: Transaction,
  actor: PeopleActor,
  changes: readonly ImportedChange[],
): Promise<void> {
  const ids = [actor.id, ...changes.map(({ before }) => before.id)];
  await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.organisationId, actor.organisationId), hasIdOf(users.id, ids)))
    .orderBy(asc(users.id))
    .for('no key update');
  const moved = changes.flatMap(({ before, unitId }) => (unitId ? [before.id] : []));
  if (moved.length > 0) {
    await tx
      .select({ id: orgUnitMembers.userId })
      .from(orgUnitMembers)
      .where(hasIdOf(orgUnitMembers.userId, moved))
      .orderBy(asc(orgUnitMembers.orgUnitId), asc(orgUnitMembers.userId))
      .for('update');
  }
}

const same = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((held) => other.includes(held));

const hasSameName = (before: PersonHere, now: PersonHere): boolean =>
  !now.fromDirectory && now.displayName === before.displayName;
// Only the one team somebody gave by hand is ever left.
const mayMove = (before: PersonHere, now: PersonHere): boolean =>
  now.unitIds.length <= 1 && now.syncedUnitIds.length === 0 && same(now.unitIds, before.unitIds);

const managerOf = ({ work }: PersonHere): string | undefined => work?.manager?.id;
const startOf = ({ work }: PersonHere): string | null => work?.startDate ?? null;

const hasSameWork = (given: ImportedWork | undefined, before: PersonHere, now: PersonHere) =>
  (given?.manager === undefined || managerOf(before) === managerOf(now)) &&
  (given?.startDate === undefined || startOf(before) === startOf(now));

/** Whether what the change was worked out from still holds. */
function isAsBefore({ before, ...change }: ImportedChange, now: PersonHere | undefined): boolean {
  return (
    now !== undefined &&
    now.email === before.email &&
    now.status !== 'deactivated' &&
    (change.displayName === undefined || hasSameName(before, now)) &&
    (change.role === undefined || same(now.roles, before.roles)) &&
    (change.unitId === undefined || mayMove(before, now)) &&
    hasSameWork(change.work, before, now)
  );
}

export type ChangeRefusal = 'above_actor' | 'role_above_actor' | 'changed_since';

/** Why these changes cannot be made, asked of the people as they are now that they are locked. */
export async function changesRefusal(
  { tx, actor, me }: Scene,
  policy: PeoplePolicy,
  changes: readonly ImportedChange[],
): Promise<ChangeRefusal | undefined> {
  const ids = changes.map(({ before }) => before.id);
  const here = await peopleById(tx, actor.organisationId, ids);
  if (!changes.every((change) => isAsBefore(change, here.get(change.before.id)))) {
    return 'changed_since';
  }
  const mine = roleNames(me);
  if (![...here.values()].every(({ roles }) => policy.mayManage(mine, roles))) {
    return 'above_actor';
  }
  // A file makes nobody who is here an admin. Whoever is one already is given nothing.
  const makesAdmin = changes.some(({ role }) => role && policy.keptRoles.includes(role));
  return makesAdmin ? 'role_above_actor' : undefined;
}

/** Writes the new names, in one statement. */
export async function renamePeople(tx: Transaction, changes: readonly ImportedChange[]) {
  const named = changes.flatMap(({ before, displayName }) =>
    displayName === undefined ? [] : [{ id: before.id, name: displayName }],
  );
  if (named.length > 0) {
    await tx.execute(sql`
      update ${users} set display_name = given."name", updated_at = now()
      from jsonb_to_recordset(${JSON.stringify(named)}::jsonb) as given ("id" uuid, "name" text)
      where ${users.id} = given."id"`);
  }
}

/**
 * Takes those who are moved out of the team they had. Done after they are in the new one, so a
 * course both teams give is never taken from them in between. By person and team together: one
 * person can leave the team that another is moved to.
 */
export async function leaveTeams(
  tx: Transaction,
  organisationId: string,
  changes: readonly ImportedChange[],
): Promise<void> {
  const left = changes.flatMap((change) =>
    leftTeam(change).map((unitId) => `${change.before.id} ${unitId}`),
  );
  if (left.length > 0) {
    const place = sql`${orgUnitMembers.userId}::text || ' ' || ${orgUnitMembers.orgUnitId}::text`;
    await tx
      .delete(orgUnitMembers)
      .where(
        and(
          eq(orgUnitMembers.organisationId, organisationId),
          eq(orgUnitMembers.source, MANUAL),
          isOneOf(sql`(${place})`, left),
        ),
      );
  }
}

const leftTeam = ({ before, unitId }: ImportedChange): string[] => (unitId ? before.unitIds : []);

/** Ends the open invites of those still waiting who get a role, as `insertRole` does for one. */
export async function endInvites(
  tx: Transaction,
  changes: readonly ImportedChange[],
): Promise<Set<string>> {
  const given = changes.flatMap(({ before, role }) => (role ? [before.id] : []));
  if (given.length === 0) {
    return new Set();
  }
  // Looked up for each invite by the person's id, not joined, for the reason `isOneOf` gives.
  const isWaiting = sql`(select ${users.status} = 'invited' and ${users.externalId} is null
    from ${users} where ${users.id} = ${personInvites.userId})`;
  const ended = await tx
    .update(personInvites)
    .set({ cancelledAt: sql`now()` })
    .where(and(hasIdOf(personInvites.userId, given), isWaiting, isLive))
    .returning({ userId: personInvites.userId });
  return new Set(ended.map(({ userId }) => userId));
}

/** The records changing each of these by hand leaves. */
export const changeRecords =
  (ended: ReadonlySet<string>, own: OwnFieldsWritten, work: WorkWritten) =>
  (change: ImportedChange): AuditEvent[] => {
    const { before, displayName, role, unitId } = change;
    const { id } = before;
    return [
      ...updated(
        id,
        [...(displayName === undefined ? [] : ['displayName' as const]), ...(work.get(id) ?? [])],
        own.get(id),
      ),
      ...updated(id, ended.has(id) ? ['invite'] : []),
      ...(role ? [{ action: 'role.given', targetId: id, details: { role } } as const] : []),
      ...(unitId
        ? [{ action: 'unit.member_added', targetId: id, details: { unitId } } as const]
        : []),
      ...leftTeam(change).map(
        (left) =>
          ({ action: 'unit.member_removed', targetId: id, details: { unitId: left } }) as const,
      ),
    ];
  };

/** The record of an edit, or none when nothing is another. Own fields are named, not what is in them. */
export function updated(
  targetId: string,
  parts: PersonField[],
  own: readonly string[] = [],
): AuditEvent[] {
  const details =
    own.length > 0
      ? { changed: [...parts, 'ownFields' as const], ownFields: [...own] }
      : { changed: parts };
  return details.changed.length > 0 ? [{ action: 'person.updated', targetId, details }] : [];
}
