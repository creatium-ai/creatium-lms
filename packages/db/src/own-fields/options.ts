import { randomUUID } from 'node:crypto';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { inSmallLetters, sameId } from '../courses/sample.js';
import { ownFieldOptions, personFieldValues as values } from '../schema.js';
import { type OwnFieldChanges, type OwnFieldOption } from './types.js';

const { id, fieldId, organisationId: owner } = ownFieldOptions;

/** The list a choice belongs to. */
export interface ListKey {
  organisationId: string;
  fieldId: string;
}

const ofList = (list: ListKey) => and(eq(owner, list.organisationId), eq(fieldId, list.fieldId));

/** A choice as it is to be. */
export interface PlacedOption extends OwnFieldOption {
  isNew: boolean;
}

/**
 * Gives each new choice its id: the same one when this request is sent again, and another one for
 * every other request. So a choice that was deleted never comes back as itself.
 */
export const placeOptions = (
  listId: string,
  { revision, options = [] }: OwnFieldChanges,
): PlacedOption[] => {
  const idOf = (key: string) =>
    sameId('own-field-option', listId, String(revision), inSmallLetters(key));
  return options.map(({ id: stays, key, name }) => ({
    id: stays ?? idOf(key ?? randomUUID()),
    name,
    isNew: stays === undefined,
  }));
};

export const isSameList = (
  now: readonly OwnFieldOption[],
  given: readonly OwnFieldOption[],
): boolean =>
  now.length === given.length &&
  given.every((option, at) => option.id === now[at].id && option.name === now[at].name);

export async function addOptions(
  tx: Transaction,
  list: ListKey,
  added: readonly { id?: string; name: string; position: number }[],
): Promise<void> {
  if (added.length > 0) {
    await tx.insert(ownFieldOptions).values(added.map((option) => ({ ...option, ...list })));
  }
}

/**
 * Makes the list this one. A choice that stays keeps its id, and with it whoever has it. One that is
 * left out is taken from whoever has it: the caller has asked for that.
 */
export async function replaceOptions(
  tx: Transaction,
  list: ListKey,
  given: readonly PlacedOption[],
): Promise<void> {
  const placed = given.map(({ id, name }, position) => ({ id, name, position }));
  const ids = placed.map((option) => option.id);
  await tx
    .delete(values)
    .where(
      and(
        eq(values.organisationId, list.organisationId),
        eq(values.fieldId, list.fieldId),
        notInArray(values.optionId, ids),
      ),
    );
  await tx.delete(ownFieldOptions).where(and(ofList(list), notInArray(id, ids)));
  // Out of each other's way first: two choices can swap their names.
  const stayed = await tx
    .update(ownFieldOptions)
    .set({ name: sql`${id}::text` })
    .where(ofList(list))
    .returning({ id });
  await tx.execute(sql`
    update ${ownFieldOptions} set name = given.name, position = given.position
    from jsonb_to_recordset(${JSON.stringify(placed)}::jsonb)
      as given (id uuid, name text, position integer)
    where ${id} = given.id and ${ofList(list)}`);
  const there = new Set(stayed.map((option) => option.id));
  await addOptions(
    tx,
    list,
    placed.filter((option) => !there.has(option.id)),
  );
}
