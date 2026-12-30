import { and, eq, sql } from 'drizzle-orm';
import { personFieldValues as values } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type Value } from './value.js';
import { valueColumns, valueOf } from './values-read.js';

/** What some people have in some fields, by person and then by field. */
export type OwnValuesOfMany = ReadonlyMap<string, ReadonlyMap<string, Value>>;

export async function ownValuesOfMany(
  db: Database,
  organisationId: string,
  userIds: readonly string[],
  fieldIds: readonly string[],
): Promise<OwnValuesOfMany> {
  const found = new Map<string, Map<string, Value>>();
  if (userIds.length === 0 || fieldIds.length === 0) {
    return found;
  }
  const { fieldId, userId } = values;
  const rows = await db
    .select({ fieldId, userId, ...valueColumns })
    .from(values)
    .where(
      and(
        eq(values.organisationId, organisationId),
        // One parameter each, however many there are.
        sql`${fieldId} = any (${sql.param([...fieldIds])}::uuid[])`,
        sql`${userId} = any (${sql.param([...userIds])}::uuid[])`,
      ),
    );
  for (const { fieldId: field, userId: person, ...stored } of rows) {
    const value = valueOf(stored);
    const theirs = found.get(person) ?? new Map<string, Value>();
    if (value !== null) {
      found.set(person, theirs.set(field, value));
    }
  }
  return found;
}

export interface HeldText {
  /** The same for two texts that no two people can both have. */
  same: string;
  /** Who has it. */
  userId: string | null;
}

/** Who has each of these texts in a unique field. The database compares them, as it will again. */
export async function holdersOf(
  db: Database,
  organisationId: string,
  field: string,
  texts: readonly string[],
): Promise<Map<string, HeldText>> {
  if (texts.length === 0) {
    return new Map();
  }
  const { rows } = (await db.execute(sql`
    select given."text", lower(given."text") as "same",
      (select held.user_id::text from ${values} held
        where held.field_id = ${field}::uuid and held.organisation_id = ${organisationId}::uuid
          and held.is_unique and lower(held.text_value) = lower(given."text")) as "userId"
    from unnest(${sql.param([...texts])}::text[]) as given ("text")`)) as unknown as {
    rows: (HeldText & { text: string })[];
  };
  return new Map(rows.map(({ text, ...held }) => [text, held]));
}
