import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type OwnFieldPart } from '../audit-own-fields.js';
import { inSmallLetters, sameId } from '../courses/sample.js';
import { ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingFields, refused } from './hold.js';
import { addOptions, isSameList, replaceOptions } from './options.js';
import { findOwnField, listOwnFields } from './read.js';
import { holdersOf, holdLostChoices } from './use.js';
import {
  type NewOwnField,
  type OwnFieldAboutName,
  type OwnFieldChanges,
  type OwnFieldDeletion,
  type OwnFieldOrderOutcome,
  type OwnFieldOutcome,
  type OwnFieldRefusal,
  type OwnFieldRow,
  type OwnFieldRules,
  type OwnFieldSeenBefore,
} from './types.js';

const idFor = ({ organisationId, id }: AuditActor, key: string | undefined): string =>
  key === undefined
    ? randomUUID()
    : sameId('own-field', organisationId, id ?? '', inSmallLetters(key));

const isField = (organisationId: string, id: string) =>
  and(eq(ownFields.organisationId, organisationId), eq(ownFields.id, id));

async function saved(tx: Transaction, organisationId: string, id: string) {
  const field = await findOwnField(tx, organisationId, id);
  return field ? ({ ok: true, field } as const) : refused('not_found');
}

/** Makes a field, as the last one. With a `key`, asking again answers with the one already made. */
export const createOwnField = (
  db: Database,
  actor: AuditActor,
  { key, options = [], ...given }: NewOwnField,
  { limit, isReserved }: OwnFieldRules,
): Promise<OwnFieldOutcome> =>
  changingFields<OwnFieldOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const id = idFor(actor, key);
    const made = await findOwnField(tx, organisationId, id);
    if (made) {
      return { ok: true, field: made };
    }
    if (isReserved(given.about, given.name)) {
      return refused('name_reserved');
    }
    const [{ count, next }] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        next: sql<number>`coalesce(max(${ownFields.position}) + 1, 0)::int`,
      })
      .from(ownFields)
      .where(and(eq(ownFields.organisationId, organisationId), eq(ownFields.about, given.about)));
    if (count >= limit) {
      return refused('too_many');
    }
    await tx.insert(ownFields).values({ ...given, id, organisationId, position: next });
    const list = { organisationId, fieldId: id };
    await addOptions(
      tx,
      list,
      options.map((name, position) => ({ name, position })),
    );
    await recordAudit(tx, actor, { action: 'own_field.created', targetId: id, details: {} });
    return saved(tx, organisationId, id);
  });

/** What of a field would be something else after these changes. */
function partsChanged(before: OwnFieldRow, changes: OwnFieldChanges): OwnFieldPart[] {
  const { options } = changes;
  const simple = (['name', 'managersSee', 'isUnique'] as const).filter(
    (part) => changes[part] !== undefined && changes[part] !== before[part],
  );
  return options && !isSameList(before.options, options) ? [...simple, 'options'] : simple;
}

function whyNot(
  before: OwnFieldRow,
  { revision, name, options = [] }: OwnFieldChanges,
  { isReserved }: OwnFieldRules,
): OwnFieldRefusal | undefined {
  if (revision !== before.revision) {
    return 'changed';
  }
  if (name !== undefined && name !== before.name && isReserved(before.about, name)) {
    return 'name_reserved';
  }
  if (options.length > 0 && before.kind !== 'choice') {
    return 'not_a_list';
  }
  const known = new Set(before.options.map(({ id }) => id));
  return options.every(({ id }) => id === undefined || known.has(id))
    ? undefined
    : 'no_such_option';
}

/** For the record: how many people lost something, if anybody did. */
const counted = ({ people }: { people: number }) => (people > 0 ? { people: String(people) } : {});

/** Changes a field as its sender saw it. Asking for what is there already is no change. */
export const changeOwnField = (
  db: Database,
  actor: AuditActor,
  id: string,
  changes: OwnFieldChanges,
  rules: OwnFieldRules,
): Promise<OwnFieldOutcome> =>
  changingFields<OwnFieldOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const before = await findOwnField(tx, organisationId, id);
    if (!before) {
      return refused('not_found');
    }
    const changed = partsChanged(before, changes);
    if (changed.length === 0) {
      return { ok: true, field: before };
    }
    const reason = whyNot(before, changes, rules);
    if (reason) {
      return refused(reason);
    }
    const { name, managersSee, isUnique, options } = changes;
    const lost = await holdLostChoices(tx, before, options ?? before.options);
    if ((changes.seenPeopleHash ?? null) !== lost.peopleHash) {
      return refused('option_in_use', lost);
    }
    await tx
      .update(ownFields)
      .set({ name, managersSee, isUnique, revision: before.revision + 1 })
      .where(isField(organisationId, id));
    if (options && changed.includes('options')) {
      await replaceOptions(tx, { organisationId, fieldId: id }, options);
    }
    const details = { changed, ...counted(lost) };
    await recordAudit(tx, actor, { action: 'own_field.updated', targetId: id, details });
    return saved(tx, organisationId, id);
  });

/** The fields of a company by id, as the sender saw them and as they are to be. */
export interface OwnFieldOrder {
  was: readonly string[];
  ids: readonly string[];
}

const isSameOrder = (now: readonly OwnFieldRow[], ids: readonly string[]): boolean =>
  now.length === ids.length && ids.every((id, at) => id === now[at].id);

/**
 * Puts the fields in another order than the sender saw. Refused when it is another by now, whether
 * somebody else moved a field, added one or deleted one. Asking for what is there is a retry.
 */
export const orderOwnFields = (
  db: Database,
  actor: AuditActor,
  about: OwnFieldAboutName,
  { was, ids }: OwnFieldOrder,
): Promise<OwnFieldOrderOutcome> =>
  changingFields<OwnFieldOrderOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const now = await listOwnFields(tx, organisationId, about);
    if (isSameOrder(now, ids)) {
      return { ok: true, fields: now };
    }
    const wanted = new Set(ids);
    if (
      !isSameOrder(now, was) ||
      wanted.size !== now.length ||
      !now.every(({ id }) => wanted.has(id))
    ) {
      return refused('changed');
    }
    const placed = JSON.stringify(ids.map((id, position) => ({ id, position })));
    await tx.execute(sql`
      update ${ownFields} set position = given.position
      from jsonb_to_recordset(${placed}::jsonb) as given (id uuid, position integer)
      where ${ownFields.id} = given.id and ${ownFields.organisationId} = ${organisationId}`);
    await recordAudit(tx, actor, {
      action: 'own_field.reordered',
      targetId: organisationId,
      details: {},
    });
    return { ok: true, fields: await listOwnFields(tx, organisationId, about) };
  });

/**
 * Deletes a field with its choices and whatever people have in it, when they are the people the sender
 * saw. Whoever is giving somebody a value in it is waited for, and counted.
 */
export const deleteOwnField = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen: OwnFieldSeenBefore,
): Promise<OwnFieldDeletion> =>
  changingFields<OwnFieldDeletion>(db, actor.organisationId, async (tx) => {
    const mine = isField(actor.organisationId, id);
    const [field] = await tx.select().from(ownFields).where(mine).for('update');
    if (!field) {
      return refused('not_found');
    }
    if (seen.revision !== field.revision) {
      return refused('changed');
    }
    const { name } = field;
    const held = await holdersOf(tx, id);
    if ((seen.peopleHash ?? null) !== held.peopleHash) {
      return refused('in_use', { ...held, inUse: [{ name, people: held.people }] });
    }
    await tx.delete(ownFields).where(mine);
    const details = { name, ...counted(held) };
    await recordAudit(tx, actor, { action: 'own_field.deleted', targetId: id, details });
    return { ok: true };
  });
