import { and, asc, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFields, personFieldValues } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type OwnValueRow } from './value.js';

/** `opened`: only the fields an admin opened to those who read people and change nobody. */
export type SeesOwnFields = 'all' | 'opened';

const { textValue, numberValue, dateValue, optionId } = personFieldValues;
export const valueColumns = { textValue, numberValue, dateValue, optionId };
type Stored = { [Column in keyof typeof valueColumns]: string | number | null };

export const valueOf = (row: Stored) =>
  row.textValue ?? row.numberValue ?? row.dateValue ?? row.optionId;

/**
 * What a person has in the fields the reader may see, in their order. Undefined when there is no
 * such field, whether the company has none or only others.
 */
export async function ownValuesOf(
  db: Database | Transaction,
  organisationId: string,
  userId: string,
  sees: SeesOwnFields,
): Promise<OwnValueRow[] | undefined> {
  const rows = await db
    .select({ id: ownFields.id, ...valueColumns })
    .from(ownFields)
    .leftJoin(
      personFieldValues,
      and(
        eq(personFieldValues.fieldId, ownFields.id),
        eq(personFieldValues.organisationId, organisationId),
        eq(personFieldValues.userId, userId),
      ),
    )
    .where(
      and(
        eq(ownFields.organisationId, organisationId),
        eq(ownFields.about, 'person'),
        sees === 'opened' ? eq(ownFields.managersSee, true) : undefined,
      ),
    )
    .orderBy(asc(ownFields.position), asc(ownFields.id));
  if (rows.length === 0) {
    return undefined;
  }
  return rows.flatMap(({ id, ...stored }) => {
    const value = valueOf(stored);
    return value === null ? [] : [{ id, value }];
  });
}
