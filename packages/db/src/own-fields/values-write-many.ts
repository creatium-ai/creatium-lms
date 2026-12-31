import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { movedSince } from '../moved-since.js';
import { ownFields, personFieldValues as values } from '../schema.js';
import { fitsKind, type Value } from './value.js';
import { valueColumns, valueOf } from './values-read.js';
import { asStored, holdFields, isSame, refuse, type Field } from './values-write.js';

/** What someone is given in one field. */
export interface GivenTo {
  userId: string;
  value: Value;
  /** What the sender saw there. Left out for someone who was only just added, and has nothing. */
  was?: Value | null;
}

const isOf = (field: Field, userIds: readonly string[]) =>
  and(
    eq(values.fieldId, field.id),
    // One parameter, however many people.
    sql`${values.userId} = any (${sql.param([...userIds])}::uuid[])`,
  );

async function storedIn(tx: Transaction, field: Field, given: readonly GivenTo[]) {
  const seen = given.flatMap(({ userId, was }) => (was === undefined ? [] : [userId]));
  const rows =
    seen.length === 0
      ? []
      : await tx
          .select({ userId: values.userId, ...valueColumns })
          .from(values)
          .where(isOf(field, seen));
  return new Map(rows.map(({ userId, ...stored }) => [userId, valueOf(stored)]));
}

// In the order of the texts, so two files that give the same ones wait for each other.
async function fill(tx: Transaction, field: Field, given: readonly GivenTo[]): Promise<void> {
  const rows = JSON.stringify(given.map(({ userId, value }) => ({ userId, value: String(value) })));
  await tx.execute(sql`
    insert into ${values} (field_id, user_id, organisation_id, kind, is_unique,
      text_value, number_value, date_value, option_id)
    select field.id, given."userId", field.organisation_id, field.kind, field.is_unique,
      case field.kind when 'text' then given."value" end,
      case field.kind when 'number' then given."value"::numeric end,
      case field.kind when 'date' then given."value"::date end,
      case field.kind when 'choice' then given."value"::uuid end
    from ${ownFields} field,
      jsonb_to_recordset(${rows}::jsonb) as given ("userId" uuid, "value" text)
    where field.id = ${field.id}
    order by lower(given."value")
    on conflict (field_id, user_id) do update set text_value = excluded.text_value,
      number_value = excluded.number_value, date_value = excluded.date_value,
      option_id = excluded.option_id, updated_at = now()`);
}

/** Gives people what they get in one field, and answers with those for whom it is something new. */
async function writeField(tx: Transaction, field: Field, given: readonly GivenTo[]) {
  const stored = await storedIn(tx, field, given);
  const has = (userId: string): Value | null => stored.get(userId) ?? null;
  const asked = given.map((one) => ({ ...one, value: asStored(field, one.value) as Value }));
  const isMoved = asked.some(({ userId, value: at, was }) =>
    movedSince(isSame, has(userId), { at, was: was && asStored(field, was) }),
  );
  refuse('own_value_moved', isMoved ? [field.id] : []);
  const changes = asked.filter(({ userId, value }) => value !== has(userId));
  const fits = changes.every(({ value }) => fitsKind(field.kind, value));
  refuse('own_value_wrong', fits ? [] : [field.id]);
  const people = changes.map(({ userId }) => userId);
  if (field.isUnique && stored.size > 0) {
    // The old texts go first: people may swap them, and no two can have one for a moment.
    await tx.delete(values).where(isOf(field, people));
  }
  if (changes.length > 0) {
    await fill(tx, field, changes);
  }
  return people;
}

/**
 * Saves what many people have in some fields, with a few statements for each field, and answers
 * with the fields that are something else by now, by person. Whoever calls holds the rows of the
 * people. That a text is taken or a choice is gone is noticed by the database, see
 * `ownValuesRefusal`.
 */
export async function writeValuesOfMany(
  tx: Transaction,
  organisationId: string,
  given: ReadonlyMap<string, readonly GivenTo[]>,
): Promise<Map<string, string[]>> {
  const written = new Map<string, string[]>();
  const fields = given.size > 0 ? await holdFields(tx, { organisationId }, [...given.keys()]) : [];
  for (const [id, field] of fields) {
    for (const userId of await writeField(tx, field, given.get(id) ?? [])) {
      written.set(userId, [...(written.get(userId) ?? []), id]);
    }
  }
  return written;
}
