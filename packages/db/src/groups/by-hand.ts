import { type AuditActor, type AuditEvent, recordAudit, type Transaction } from '../audit.js';
import { type GroupField } from '../audit-groups.js';
import { inSmallLetters, sameId } from '../same-id.js';
import { groups } from '../schema.js';
import { movedFields, movedSince } from '../moved-since.js';
import { type Database } from '../sign-in.js';
import { createGroup, deleteGroup, updateGroup } from './change.js';
import { withdrawDirectory } from './directory.js';
import { retryOnDeadlock } from './failures.js';
import { addMembersFrom, removeMembersFrom } from './member-changes.js';
import { findGroupToChange, lockMembers } from './people-seen.js';
import { findGroup, inOrganisation } from './read.js';
import {
  type AddedMembers,
  type GroupChanges,
  type GroupDeletion,
  type GroupEdit,
  type GroupEditOutcome,
  type GroupOutcome,
  type NewGroupByHand,
  type RemovedMembers,
} from './types.js';

const MANUAL = 'manual';

/** The same person asking again with the same key names the same group; for anybody else it is another. */
const groupIdOf = ({ organisationId, id }: AuditActor, key: string): string =>
  sameId('group', organisationId, id ?? '', inSmallLetters(key));

/**
 * Makes a group and keeps a record of who did. With a `key`, asking again after a lost answer gives
 * the group made the first time, as it is by now, and records nothing.
 */
export const createGroupByHand = (
  db: Database,
  actor: AuditActor,
  { key, ...given }: NewGroupByHand,
): Promise<GroupOutcome> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    const id = key === undefined ? undefined : groupIdOf(actor, key);
    const outcome = await createGroup(tx, organisationId, given, id);
    if (!outcome.ok) {
      const made = id && (await findGroup(tx, organisationId, id));
      return made ? { ok: true, group: made } : outcome;
    }
    const targetId = outcome.group.id;
    await recordAudit(tx, actor, { action: 'group.created', targetId, details: {} });
    return outcome;
  });

// Nobody can change the group, or put people in it, until the transaction ends.
async function locked(tx: Transaction, organisationId: string, id: string) {
  const [row] = await tx
    .select({
      name: groups.name,
      description: groups.description,
      source: groups.source,
      directoryPath: groups.directoryPath,
    })
    .from(groups)
    .where(inOrganisation(organisationId, id))
    .for('update');
  return row;
}

// Directory paths are exact. The usual comparison of trimmed text would miss a trailing space.
function conflicts(
  before: Awaited<ReturnType<typeof locked>>,
  changes: GroupChanges,
  { directoryPath, ...was }: GroupChanges = {},
): (keyof GroupChanges)[] {
  const fields: (keyof GroupChanges)[] = movedFields(before, changes, was);
  const at = changes.directoryPath;
  if (at !== undefined && movedSince(Object.is, before.directoryPath, { at, was: directoryPath })) {
    fields.push('directoryPath');
  }
  return fields;
}

/** Changes the group's details. Only a change to the exact link releases its memberships. */
export const updateGroupByHand = (
  db: Database,
  actor: AuditActor,
  id: string,
  changes: GroupEdit,
): Promise<GroupEditOutcome> => retryOnDeadlock(() => editOnce(db, actor, id, changes));

const editOnce = (
  db: Database,
  actor: AuditActor,
  id: string,
  { was, ...changes }: GroupEdit,
): Promise<GroupEditOutcome> =>
  db.transaction(async (tx) => {
    const before = await locked(tx, actor.organisationId, id);
    const fields = before?.source === MANUAL ? conflicts(before, changes, was) : [];
    if (fields.length > 0) {
      return { ok: false, refused: 'changed_meanwhile', fields };
    }
    const outcome = await updateGroup(tx, actor.organisationId, id, changes);
    if (outcome.ok) {
      const changed = (['name', 'description', 'directoryPath'] satisfies GroupField[]).filter(
        (field) => outcome.group[field] !== before?.[field],
      );
      if (changed.includes('directoryPath') && before.directoryPath !== null) {
        await withdrawDirectory(tx, actor, id);
        outcome.group = (await findGroupToChange(tx, actor.organisationId, id)) ?? outcome.group;
      }
      if (changed.length > 0) {
        await recordAudit(tx, actor, {
          action: 'group.updated',
          targetId: id,
          details: { changed },
        });
      }
    }
    return outcome;
  });

/**
 * Deletes a group, unless other people are in it than the caller saw: `seen` is the `membersHash` of
 * the group. Left out, nothing is compared. The record keeps its name and how many were in it.
 */
export const deleteGroupByHand = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen?: string,
): Promise<GroupDeletion> =>
  db.transaction(async (tx) => {
    const group = await locked(tx, actor.organisationId, id);
    const people = group && (await lockMembers(tx, id));
    if (group?.source === MANUAL && seen !== undefined && seen !== people?.hash) {
      return 'members_moved';
    }
    const outcome = await deleteGroup(tx, actor.organisationId, id);
    if (outcome === 'deleted' && people) {
      const details = { name: group.name, members: String(people.members) };
      await recordAudit(tx, actor, { action: 'group.deleted', targetId: id, details });
    }
    return outcome;
  });

/** One record about the group, and one about each person, so the log finds it by either. */
function membersRecords(
  groupId: string,
  personIds: string[],
  how: 'added' | 'removed',
): AuditEvent[] {
  if (personIds.length === 0) {
    return [];
  }
  const people = String(personIds.length);
  return [
    { action: `group.members_${how}`, targetId: groupId, details: { people } },
    ...personIds.map((targetId): AuditEvent => ({
      action: `group.person_${how}`,
      targetId,
      details: { groupId },
    })),
  ];
}

/** Adds people to a group by hand and records those who were not in it by hand before. */
export const addMembersByHand = (
  db: Database,
  actor: AuditActor,
  groupId: string,
  personIds: string[],
): Promise<AddedMembers | undefined> =>
  retryOnDeadlock(() =>
    db.transaction(async (tx) => {
      const answer = await addMembersFrom(tx, actor.organisationId, groupId, personIds, MANUAL);
      await recordAudit(tx, actor, membersRecords(groupId, answer?.added ?? [], 'added'));
      return answer;
    }),
  );

/** Takes people out who were added by hand, and records each, also one a sync still holds. */
export const removeMembersByHand = (
  db: Database,
  actor: AuditActor,
  groupId: string,
  personIds: string[],
): Promise<RemovedMembers | undefined> =>
  retryOnDeadlock(() =>
    db.transaction(async (tx) => {
      const outcome = await removeMembersFrom(tx, actor.organisationId, groupId, personIds, MANUAL);
      await recordAudit(tx, actor, membersRecords(groupId, outcome?.taken ?? [], 'removed'));
      return outcome?.answer;
    }),
  );
