import { and, eq, notInArray, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFieldOptions, personFieldValues as values } from '../schema.js';
import { type GivenOption, type OwnFieldOption } from './types.js';

const { id, fieldId, organisationId: owner } = ownFieldOptions;

/** The list a choice belongs to. */
export interface ListKey {
  organisationId: string;
  fieldId: string;
}

const ofList = (list: ListKey) => and(eq(owner, list.organisationId), eq(fieldId, list.fieldId));

/** Whether the list is this already. A new choice counts by its name: it may have been added before. */
export const isSameList = (
  now: readonly OwnFieldOption[],
  given: readonly GivenOption[],
): boolean =>
  now.length === given.length &&
  given.every(
    (option, at) => option.name === now[at].name && (option.id ?? now[at].id) === now[at].id,
  );

export async function addOptions(
  tx: Transaction,
  list: ListKey,
  added: readonly { name: string; position: number }[],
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
  given: readonly GivenOption[],
): Promise<void> {
  const placed = given.map((option, position) => ({ ...option, position }));
  const kept = placed.filter((option) => option.id !== undefined);
  const keptIds = kept.map((option) => option.id as string);
  await tx
    .delete(values)
    .where(
      and(
        eq(values.organisationId, list.organisationId),
        eq(values.fieldId, list.fieldId),
        keptIds.length > 0 ? notInArray(values.optionId, keptIds) : undefined,
      ),
    );
  await tx
    .delete(ownFieldOptions)
    .where(and(ofList(list), keptIds.length > 0 ? notInArray(id, keptIds) : undefined));
  if (kept.length > 0) {
    // Out of each other's way first: two choices can swap their names.
    await tx
      .update(ownFieldOptions)
      .set({ name: sql`${id}::text` })
      .where(ofList(list));
    await tx.execute(sql`
      update ${ownFieldOptions} set name = given.name, position = given.position
      from jsonb_to_recordset(${JSON.stringify(kept)}::jsonb)
        as given (id uuid, name text, position integer)
      where ${id} = given.id and ${ofList(list)}`);
  }
  await addOptions(
    tx,
    list,
    placed.flatMap((option) =>
      option.id === undefined ? [{ name: option.name, position: option.position }] : [],
    ),
  );
}
