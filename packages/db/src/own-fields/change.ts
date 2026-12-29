import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type OwnFieldPart } from '../audit-own-fields.js';
import { inSmallLetters, sameId } from '../courses/sample.js';
import { ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingFields, refused } from './hold.js';
import {
  addOptions,
  isSameList,
  type PlacedOption,
  placeOptions,
  replaceOptions,
} from './options.js';
import { findOwnField, listOwnFields, wasDeleted } from './read.js';
import {
  type NewOwnField,
  type OwnFieldAboutName,
  type OwnFieldChanges,
  type OwnFieldOrderOutcome,
  type OwnFieldOutcome,
  type OwnFieldRefusal,
  type OwnFieldRow,
  type OwnFieldRules,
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

/**
 * Whether a field already made can be what is asked for again. Its kind never changes. The rest is
 * only known until its first change: after that, somebody may have named it otherwise.
 */
const isAsAsked = (made: OwnFieldRow, { options = [], ...given }: NewOwnField): boolean =>
  made.kind === given.kind &&
  (made.revision > 0 ||
    (made.name === given.name &&
      made.isUnique === given.isUnique &&
      made.managersSee === given.managersSee &&
      made.options.map(({ name }) => name).join('\n') === options.join('\n')));

/**
 * Makes a field, as the last one. With a `key`, asking again answers with the one already made, and
 * never makes it a second time: old changes of the first one would then be changes of the second.
 * Asking for another field with the same key is refused, so that nobody's edit is lost unseen.
 */
export const createOwnField = (
  db: Database,
  actor: AuditActor,
  asked: NewOwnField,
  { limit, isReserved }: OwnFieldRules,
): Promise<OwnFieldOutcome> =>
  changingFields<OwnFieldOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const { key, options = [], ...given } = asked;
    const id = idFor(actor, key);
    const made = await findOwnField(tx, organisationId, id);
    if (made) {
      return isAsAsked(made, asked) ? { ok: true, field: made } : refused('made_otherwise');
    }
    if (key !== undefined && (await wasDeleted(tx, organisationId, id))) {
      return refused('deleted_meanwhile');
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
function partsChanged(
  before: OwnFieldRow,
  changes: OwnFieldChanges,
  options: readonly PlacedOption[] | undefined,
): OwnFieldPart[] {
  const simple = (['name', 'managersSee', 'isUnique'] as const).filter(
    (part) => changes[part] !== undefined && changes[part] !== before[part],
  );
  return options && !isSameList(before.options, options) ? [...simple, 'options'] : simple;
}

function whyNot(
  before: OwnFieldRow,
  { revision, name }: OwnFieldChanges,
  options: readonly PlacedOption[],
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
  return options.every(({ id, isNew }) => isNew || known.has(id)) ? undefined : 'no_such_option';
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
    const options = changes.options && placeOptions(id, changes);
    const changed = partsChanged(before, changes, options);
    if (changed.length === 0) {
      return { ok: true, field: before };
    }
    const reason = whyNot(before, changes, options ?? [], rules);
    if (reason) {
      return refused(reason);
    }
    const { name, managersSee, isUnique } = changes;
    await tx
      .update(ownFields)
      .set({ name, managersSee, isUnique, revision: before.revision + 1 })
      .where(isField(organisationId, id));
    if (options && changed.includes('options')) {
      await replaceOptions(tx, { organisationId, fieldId: id }, options);
    }
    const event = { action: 'own_field.updated', targetId: id, details: { changed } } as const;
    await recordAudit(tx, actor, event);
    return saved(tx, organisationId, id);
  });

export interface OwnFieldOrder {
  /** What stood for the fields and their order when the sender looked. */
  seen: string;
  /** Every field, as they are to be. */
  ids: readonly string[];
}

/**
 * Puts the fields in another order than the sender saw. Refused when that is another by now: somebody
 * moved a field, even if it was put back since, added one or deleted one. Asking for the order that
 * is there is a retry.
 */
export const orderOwnFields = (
  db: Database,
  actor: AuditActor,
  about: OwnFieldAboutName,
  { seen, ids }: OwnFieldOrder,
): Promise<OwnFieldOrderOutcome> =>
  changingFields<OwnFieldOrderOutcome>(db, actor.organisationId, async (tx) => {
    const { organisationId } = actor;
    const now = await listOwnFields(tx, organisationId, about);
    const there = now.fields.map(({ id }) => id);
    if (there.join() === ids.join()) {
      return { ok: true, ...now };
    }
    if (seen !== now.order || [...there].sort().join() !== [...ids].sort().join()) {
      return refused('changed');
    }
    const placed = JSON.stringify(ids.map((id, at) => ({ id, at })));
    // After every place there is, so that none of them stands where it stood before.
    await tx.execute(sql`
      update ${ownFields} set position = given.at + (
        select max(f.position) + 1 from own_fields f
        where f.organisation_id = ${organisationId} and f.about = ${about})
      from jsonb_to_recordset(${placed}::jsonb) as given (id uuid, at integer)
      where ${ownFields.id} = given.id and ${ownFields.organisationId} = ${organisationId}`);
    await recordAudit(tx, actor, {
      action: 'own_field.reordered',
      targetId: organisationId,
      details: {},
    });
    return { ok: true, ...(await listOwnFields(tx, organisationId, about)) };
  });

export type OwnFieldDeletion = 'deleted' | OwnFieldRefusal;

/** Deletes a field with its choices. `seen` is the revision the sender saw. */
export async function deleteOwnField(
  db: Database,
  actor: AuditActor,
  id: string,
  seen: number,
): Promise<OwnFieldDeletion> {
  const { organisationId } = actor;
  const outcome = await changingFields<OwnFieldDeletion>(db, organisationId, async (tx) => {
    const field = await findOwnField(tx, organisationId, id);
    if (!field) {
      return 'not_found';
    }
    if (seen !== field.revision) {
      return 'changed';
    }
    await tx.delete(ownFields).where(isField(organisationId, id));
    const details = { name: field.name };
    await recordAudit(tx, actor, { action: 'own_field.deleted', targetId: id, details });
    return 'deleted';
  });
  return typeof outcome === 'string' ? outcome : outcome.refused;
}
