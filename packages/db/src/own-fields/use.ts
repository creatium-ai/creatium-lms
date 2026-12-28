import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFields, personFieldValues as values } from '../schema.js';
import { type InUse, type OwnFieldOption, type OwnFieldRow } from './types.js';

/** How many people have a value in a field. */
export async function peopleWith(tx: Transaction, fieldId: string): Promise<number> {
  const [{ people }] = await tx
    .select({ people: count() })
    .from(values)
    .where(eq(values.fieldId, fieldId));
  return people;
}

/**
 * The choices of the list that are left out of `given` and that somebody has, the most used first.
 * Nobody is given one of them until the transaction ends.
 */
export async function choicesToLose(
  tx: Transaction,
  { id, options }: OwnFieldRow,
  given: readonly OwnFieldOption[],
): Promise<InUse[]> {
  const kept = new Set(given.map((one) => one.id));
  const left = new Map(options.filter((one) => !kept.has(one.id)).map((one) => [one.id, one.name]));
  if (left.size === 0) {
    return [];
  }
  // Whoever saves a value holds its field too.
  await tx.select({ id: ownFields.id }).from(ownFields).where(eq(ownFields.id, id)).for('update');
  const people = count();
  const used = await tx
    .select({ optionId: values.optionId, people })
    .from(values)
    .where(and(eq(values.fieldId, id), inArray(values.optionId, [...left.keys()])))
    .groupBy(values.optionId)
    .orderBy(desc(people), values.optionId);
  return used.map((one) => ({
    name: left.get(one.optionId as string) as string,
    people: one.people,
  }));
}
