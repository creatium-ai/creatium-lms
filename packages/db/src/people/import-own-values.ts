import { type Transaction } from '../audit.js';
import { type OwnValueRow, type Value } from '../own-fields/value.js';
import { ownValuesRefusal, type OwnValueRefusal } from '../own-fields/values-write.js';
import { writeValuesOfMany, type GivenTo } from '../own-fields/values-write-many.js';

/** A value for someone who is here, and what they had when it was worked out. */
export interface OwnValueChange extends OwnValueRow {
  was: Value | null;
}

interface Holder {
  id: string;
  ownFields?: readonly (OwnValueRow & { was?: Value | null })[];
}

/** Writes what a file gives people in the company's own fields. The answer is by person. */
export function giveOwnValues(
  tx: Transaction,
  organisationId: string,
  people: readonly Holder[],
): Promise<Map<string, string[]>> {
  const byField = new Map<string, GivenTo[]>();
  for (const { id: userId, ownFields = [] } of people) {
    for (const { id, value, was } of ownFields) {
      const given = byField.get(id) ?? [];
      given.push({ userId, value, was });
      byField.set(id, given);
    }
  }
  return writeValuesOfMany(tx, organisationId, byField);
}

// A value of another kind is none of these: whoever reads the file has to rule it out.
const REFUSALS: ReadonlyMap<OwnValueRefusal | undefined, 'gone' | 'changed_since'> = new Map([
  ['own_field_gone', 'gone'],
  ['own_choice_gone', 'gone'],
  ['own_value_moved', 'changed_since'],
  // It was free when the file was read.
  ['own_value_taken', 'changed_since'],
] as const);

/** What stood in the way of a value, as the answer to the import. */
export const refusalOfValues = (err: unknown): 'gone' | 'changed_since' | undefined =>
  REFUSALS.get(ownValuesRefusal(err)?.reason);
