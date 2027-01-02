import { and, asc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { faultOf } from '../db-fault.js';
import { movedSince } from '../moved-since.js';
import { ownFieldOptions, ownFields, personFieldValues as values } from '../schema.js';
import { fitsKind, isUuid, type OwnValueGiven, type Value } from './value.js';
import { valueColumns, valueOf } from './values-read.js';

export type OwnValueRefusal =
  /** There is no such field, or no longer. */
  | 'own_field_gone'
  /** The field holds something of another kind. */
  | 'own_value_wrong'
  /** The choice is not in the list of the field, or no longer. */
  | 'own_choice_gone'
  /** Someone else changed it since the sender looked. */
  | 'own_value_moved'
  /** The field is unique, and somebody has this already. */
  | 'own_value_taken';

/** Thrown inside the change of a person, so that nothing of it is saved. */
export class OwnValuesRefused extends Error {
  constructor(
    readonly reason: OwnValueRefusal,
    readonly fieldIds: readonly string[],
  ) {
    super(reason);
  }
}

interface Of {
  organisationId: string;
  userId: string;
}
export type Field = Pick<typeof ownFields.$inferSelect, 'id' | 'kind' | 'isUnique'>;
interface Change {
  field: Field;
  value: Value | null;
}

export function refuse(reason: OwnValueRefusal, fieldIds: readonly string[]): void {
  if (fieldIds.length > 0) {
    throw new OwnValuesRefused(reason, fieldIds);
  }
}

const idsOf = (changes: readonly Change[]): string[] => changes.map(({ field }) => field.id);

// Held to the end, so a field is not deleted between this look and the write.
export async function holdFields(
  tx: Transaction,
  { organisationId }: Pick<Of, 'organisationId'>,
  ids: readonly string[],
) {
  const { id, kind, isUnique } = ownFields;
  const fields = await tx
    .select({ id, kind, isUnique })
    .from(ownFields)
    .where(
      and(
        eq(ownFields.organisationId, organisationId),
        eq(ownFields.about, 'person'),
        inArray(id, [...ids]),
      ),
    )
    .orderBy(asc(id))
    .for('key share');
  const found = new Map(fields.map((field) => [field.id, field]));
  refuse(
    'own_field_gone',
    ids.filter((one) => !found.has(one)),
  );
  return found;
}

async function storedOf(tx: Transaction, { userId }: Of, ids: readonly string[]) {
  const rows = await tx
    .select({ id: values.fieldId, ...valueColumns })
    .from(values)
    .where(and(eq(values.userId, userId), inArray(values.fieldId, [...ids])));
  return new Map(rows.map(({ id, ...stored }) => [id, valueOf(stored)]));
}

/** Choices that are not in the list of their field. */
async function notInList(tx: Transaction, changes: readonly Change[]): Promise<Change[]> {
  const chosen = changes.filter(({ field, value }) => field.kind === 'choice' && value !== null);
  if (chosen.length === 0) {
    return [];
  }
  const { id, fieldId } = ownFieldOptions;
  const wanted = chosen.map(({ value }) => String(value));
  const options = await tx.select({ id, fieldId }).from(ownFieldOptions).where(inArray(id, wanted));
  const known = new Set(options.map((option) => `${option.fieldId} ${option.id}`));
  return chosen.filter(({ field, value }) => !known.has(`${field.id} ${value}`));
}

/** Fields in which somebody else has the same. It never says who. */
async function takenIn(tx: Transaction, { userId }: Of, changes: readonly Change[]) {
  const alike = changes
    .filter(({ field, value }) => field.isUnique && value !== null)
    .map(({ field, value }) =>
      and(
        eq(values.fieldId, field.id),
        sql`${values.isUnique}`,
        sql`lower(${values.textValue}) = lower(${value}::text)`,
      ),
    );
  if (alike.length === 0) {
    return [];
  }
  const rows = await tx
    .select({ id: values.fieldId })
    .from(values)
    .where(and(or(...alike), ne(values.userId, userId)));
  return rows.map(({ id }) => id);
}

const rowOf = (of: Of, { field: { id: fieldId, kind, isUnique }, value }: Change) => ({
  ...{ ...of, fieldId, kind, isUnique },
  textValue: kind === 'text' ? (value as string) : null,
  numberValue: kind === 'number' ? (value as number) : null,
  dateValue: kind === 'date' ? (value as string) : null,
  optionId: kind === 'choice' ? (value as string) : null,
});

async function write(tx: Transaction, of: Of, changes: readonly Change[]): Promise<void> {
  const emptied = idsOf(changes.filter(({ value }) => value === null));
  const filled = changes.filter(({ value }) => value !== null).map((change) => rowOf(of, change));
  if (emptied.length > 0) {
    await tx
      .delete(values)
      .where(and(eq(values.userId, of.userId), inArray(values.fieldId, emptied)));
  }
  if (filled.length > 0) {
    await tx
      .insert(values)
      .values(filled)
      .onConflictDoUpdate({
        target: [values.fieldId, values.userId],
        set: {
          textValue: sql`excluded.text_value`,
          numberValue: sql`excluded.number_value`,
          dateValue: sql`excluded.date_value`,
          optionId: sql`excluded.option_id`,
          updatedAt: sql`now()`,
        },
      });
  }
}

export const isSame = (one: Value | null, other: Value | null): boolean => one === other;
// The id of a choice is the same id however it was typed.
export const asStored = (field: Field | undefined, value: Value | null): Value | null =>
  field?.kind === 'choice' && isUuid(value) ? value.toLowerCase() : value;

/**
 * Saves what a person has in some fields, and answers with those that are something else by now.
 * Whoever calls holds the person's row. `was` holds what the sender saw; a field left out of it is
 * written whatever is there.
 */
export async function writeOwnValues(
  tx: Transaction,
  of: Of,
  given: readonly OwnValueGiven[],
  was: readonly OwnValueGiven[] = [],
): Promise<string[]> {
  const ids = given.map(({ id }) => id);
  const fields = await holdFields(tx, of, ids);
  const stored = await storedOf(tx, of, ids);
  const seen = new Map(was.map(({ id, value }) => [id, asStored(fields.get(id), value)]));
  const asked = given.map(({ id, value }): Change => {
    const field = fields.get(id) as Field;
    return { field, value: asStored(field, value) };
  });
  const moved = asked.filter(({ field: { id }, value: at }) =>
    movedSince(isSame, stored.get(id) ?? null, { at, was: seen.get(id) }),
  );
  refuse('own_value_moved', idsOf(moved));
  const changes = asked.filter(({ field, value }) => value !== (stored.get(field.id) ?? null));
  const wrong = changes.filter(
    ({ field, value }) => value !== null && !fitsKind(field.kind, value),
  );
  refuse('own_value_wrong', idsOf(wrong));
  refuse('own_choice_gone', idsOf(await notInList(tx, changes)));
  refuse('own_value_taken', await takenIn(tx, of, changes));
  await write(tx, of, changes);
  return idsOf(changes);
}

const RACES: ReadonlyMap<string | undefined, OwnValueRefusal> = new Map([
  // Two people were given the same at one moment, or a choice was deleted at that moment.
  ['person_field_values_unique_text', 'own_value_taken'],
  ['person_field_values_option_field_fk', 'own_choice_gone'],
] as const);

/** Why nothing was saved, also when only the database noticed. Then it is not known in which field. */
export function ownValuesRefusal(err: unknown): OwnValuesRefused | undefined {
  if (err instanceof OwnValuesRefused) {
    return err;
  }
  const reason = RACES.get(faultOf(err).constraint);
  return reason && new OwnValuesRefused(reason, []);
}
