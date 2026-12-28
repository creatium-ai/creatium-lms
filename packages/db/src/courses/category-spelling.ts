import { and, eq, isNotNull, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { courses } from '../schema.js';
import { oneSpelling, sameText } from './same-text.js';

/** Every spelling a company has, in the order of the alphabet. */
export async function categoriesInUse(
  tx: Transaction,
  organisationId: string,
  only?: SQL,
): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ category: courses.category })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), isNotNull(courses.category), only))
    .orderBy(courses.category);
  return rows.flatMap(({ category }) => category ?? []);
}

const isSameCategory = (one: string, other: string): boolean =>
  one.toLowerCase() === other.toLowerCase();

/** A few letters become two in the one spelling. A name that grows by it could be too long to store. */
export function newSpelling(typed: string): string {
  const plain = oneSpelling(typed);
  return plain.length > typed.length ? typed : plain;
}

/**
 * The one in use that a typed name stands for: in any letter case, as it is typed or in the one
 * spelling. Old names can differ in what nobody sees, and each of those can still be meant.
 */
export const exactlyIn = (inUse: readonly string[], typed: string): string | undefined =>
  inUse.find((name) => isSameCategory(name, typed)) ??
  inUse.find((name) => isSameCategory(name, newSpelling(typed)));

/** Without an exact one: one in use that reads the same, from before names had one spelling. */
export const alikeIn = (inUse: readonly string[], typed: string): string | undefined =>
  inUse.find((name) => sameText(name) === sameText(typed));

/** What a course is filed under for a typed name, so that no second category looks like one here. */
export function filedAs(inUse: readonly string[], typed: string): string {
  const exact = exactlyIn(inUse, typed);
  if (exact !== undefined) {
    return isSameCategory(exact, typed) ? typed : newSpelling(typed);
  }
  return alikeIn(inUse, typed) ?? newSpelling(typed);
}
