import { and, count, eq, inArray, isNotNull } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFields, personFieldValues as values } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type GivenOption, type InUse, type OwnFieldRow } from './types.js';

type Reader = Database | Transaction;

export interface FieldUse {
  /** How many people have a value in it. */
  people: number;
  /** The choices somebody has, the most used first. */
  options: { id: string; people: number }[];
}

export async function peopleWith(db: Reader, fieldId: string): Promise<number> {
  const [{ people }] = await db
    .select({ people: count() })
    .from(values)
    .where(eq(values.fieldId, fieldId));
  return people;
}

const mostFirst = (one: { people: number }, other: { people: number }) => other.people - one.people;

async function optionsInUse(db: Reader, fieldId: string, ids?: readonly string[]) {
  const rows = await db
    .select({ id: values.optionId, people: count() })
    .from(values)
    .where(
      and(
        eq(values.fieldId, fieldId),
        isNotNull(values.optionId),
        ids && inArray(values.optionId, [...ids]),
      ),
    )
    .groupBy(values.optionId);
  return rows.map(({ id, people }) => ({ id: id as string, people })).sort(mostFirst);
}

/** Undefined when the company has no such field. */
export async function useOfField(
  db: Database,
  organisationId: string,
  fieldId: string,
): Promise<FieldUse | undefined> {
  const [field] = await db
    .select({ id: ownFields.id })
    .from(ownFields)
    .where(and(eq(ownFields.organisationId, organisationId), eq(ownFields.id, fieldId)));
  return (
    field && { people: await peopleWith(db, fieldId), options: await optionsInUse(db, fieldId) }
  );
}

/**
 * The choices of a list that are left out of `given` and that somebody has, by name. Nobody is given
 * one of them, or loses it, until the transaction ends.
 */
export async function holdLostChoices(
  tx: Transaction,
  { id, options }: OwnFieldRow,
  given: readonly GivenOption[],
): Promise<InUse[]> {
  const kept = new Set(given.map((one) => one.id));
  const left = new Map(options.filter((one) => !kept.has(one.id)).map((one) => [one.id, one.name]));
  if (left.size === 0) {
    return [];
  }
  // Whoever saves a value holds its field too.
  await tx.select({ id: ownFields.id }).from(ownFields).where(eq(ownFields.id, id)).for('update');
  const used = await optionsInUse(tx, id, [...left.keys()]);
  return used.map((one) => ({ name: left.get(one.id) as string, people: one.people }));
}
