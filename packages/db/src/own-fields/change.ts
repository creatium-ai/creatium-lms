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
import { holdLostChoices, peopleWith } from './use.js';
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
    const lost = options ? await holdLostChoices(tx, before, options) : [];
    const people = lost.reduce((sum, one) => sum + one.people, 0);
    if (people !== (changes.removeFromPeople ?? 0)) {
      return refused('option_in_use', lost);
    }
    await tx
      .update(ownFields)
      .set({ name, managersSee, isUnique, revision: before.revision + 1 })
      .where(isField(organisationId, id));
    if (options && changed.includes('options')) {
      await replaceOptions(tx, { organisationId, fieldId: id }, options);
    }
    const details = { changed, ...(people > 0 && { people: String(people) }) };
    await recordAudit(tx, actor, { action: 'own_field.updated', targetId: id, details });
    return saved(tx, organisationId, id);
  });

/** Puts the fields in this order. It has to name all there are, or it was made from an older list. */
export const orderOwnFields = (
  db: Database,
  actor: AuditActor,
  about: OwnFieldAboutName,
  ids: readonly string[],
): Promise<OwnFieldOrderOutcome> =>
  changingFields<OwnFieldOrderOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const now = await listOwnFields(tx, organisationId, about);
    const known = new Set(now.map(({ id }) => id));
    if (ids.length !== now.length || !ids.every((id) => known.has(id))) {
      return refused('changed');
    }
    if (ids.every((id, at) => id === now[at].id)) {
      return { ok: true, fields: now };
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
 * Deletes a field with its choices and whatever people have in it, when that is as many people as the
 * sender saw. Whoever is giving somebody a value in it is waited for, and counted.
 */
export const deleteOwnField = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen: OwnFieldSeenBefore = {},
): Promise<OwnFieldDeletion> =>
  changingFields<OwnFieldDeletion>(db, actor.organisationId, async (tx) => {
    const mine = isField(actor.organisationId, id);
    const [field] = await tx.select().from(ownFields).where(mine).for('update');
    if (!field) {
      return refused('not_found');
    }
    const { name, revision } = field;
    if ((seen.revision ?? revision) !== revision) {
      return refused('changed');
    }
    const people = await peopleWith(tx, id);
    if (people !== (seen.people ?? 0)) {
      return refused('in_use', [{ name, people }]);
    }
    await tx.delete(ownFields).where(mine);
    const details = { name, ...(people > 0 && { people: String(people) }) };
    await recordAudit(tx, actor, { action: 'own_field.deleted', targetId: id, details });
    return { ok: true };
  });
