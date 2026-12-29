import { and, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFields, personFieldValues as values } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type Lost, type OwnFieldOption, type OwnFieldRow } from './types.js';

type Reader = Database | Transaction;

/** People, and what stands for exactly them. */
export interface Holders {
  people: number;
  peopleHash: string | null;
}
export interface FieldUse extends Holders {
  /** The choices somebody has, the most used first. */
  options: { id: string; people: number }[];
}

const inField = (fieldId: string, optionIds?: readonly string[]) =>
  and(eq(values.fieldId, fieldId), optionIds && inArray(values.optionId, [...optionIds]));

/**
 * Who has a value in a field, or one of these choices of it. The hash is another one as soon as one
 * of them is, or has another of the choices, also when they are as many as before.
 */
export async function holdersOf(
  db: Reader,
  fieldId: string,
  optionIds?: readonly string[],
): Promise<Holders> {
  const { optionId, userId } = values;
  const who = optionIds ? sql`${optionId} || ' ' || ${userId}` : sql`${userId}::text`;
  const order = optionIds ? sql`${optionId}, ${userId}` : sql`${userId}`;
  const [held] = await db
    .select({
      people: count(),
      peopleHash: sql<string | null>`encode(sha256(convert_to(
        string_agg(${who}, ',' order by ${order}), 'UTF8')), 'hex')`,
    })
    .from(values)
    .where(inField(fieldId, optionIds));
  return held;
}

async function optionsInUse(db: Reader, fieldId: string, ids?: readonly string[]) {
  const people = count();
  const rows = await db
    .select({ id: values.optionId, people })
    .from(values)
    .where(and(inField(fieldId, ids), isNotNull(values.optionId)))
    .groupBy(values.optionId)
    .orderBy(desc(people), values.optionId);
  return rows.map(({ id, people }) => ({ id: id as string, people }));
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
  return field && { ...(await holdersOf(db, fieldId)), options: await optionsInUse(db, fieldId) };
}

/**
 * Who loses a choice of the list that is left out of `given`. Nobody is given one of them, or loses
 * it, until the transaction ends.
 */
export async function holdLostChoices(
  tx: Transaction,
  { id, options }: OwnFieldRow,
  given: readonly OwnFieldOption[],
): Promise<Lost> {
  const kept = new Set(given.map((one) => one.id));
  const left = new Map(options.filter((one) => !kept.has(one.id)).map((one) => [one.id, one.name]));
  if (left.size === 0) {
    return { people: 0, peopleHash: null, inUse: [] };
  }
  // Whoever saves a value holds its field too.
  await tx.select({ id: ownFields.id }).from(ownFields).where(eq(ownFields.id, id)).for('update');
  const ids = [...left.keys()];
  const used = await optionsInUse(tx, id, ids);
  const inUse = used.map((one) => ({ name: left.get(one.id) as string, people: one.people }));
  return { ...(await holdersOf(tx, id, ids)), inUse };
}

/** Whether the sender saw exactly these people. When there are none, nobody loses anything. */
export const areAsSeen = ({ people, peopleHash }: Holders, seen?: string): boolean =>
  people === 0 || peopleHash === seen;

/** For the record: how many people lost something, if anybody did. */
export const counted = ({ people }: { people: number }) =>
  people > 0 ? { people: String(people) } : {};
