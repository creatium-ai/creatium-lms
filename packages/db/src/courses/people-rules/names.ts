import { and, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { listOwnFields } from '../../own-fields/read.js';
import { groups } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type OpensFor, type PeopleCondition } from '../items/for-people.js';

/** What of the people of the company an author may read, and so choose from. */
export interface SeesPeople {
  groups: boolean;
  /** `opened`: only the fields that an admin opened to who reads people. */
  fields: 'all' | 'opened' | 'none';
}
const SEES_NOBODY: SeesPeople = { groups: false, fields: 'none' };

/** A condition with its names, as far as it may be seen. */
export type NamedCondition =
  { state: 'hidden' } | { state: 'gone' | 'there'; name: string | null; answer?: string | null };

type Fields = Awaited<ReturnType<typeof listOwnFields>>['fields'];
export type Names = (condition: PeopleCondition) => NamedCondition;

function namedField(fields: Fields, { field, is }: { field: string; is: string }): NamedCondition {
  const found = fields.find(({ id }) => id === field);
  if (!found) {
    return { state: 'gone', name: null, answer: null };
  }
  const choice = found.options.find(({ id }) => id === is.toLowerCase())?.name ?? null;
  const answer = found.kind === 'text' ? is : choice;
  return { state: answer === null ? 'gone' : 'there', name: found.name, answer };
}

const fieldsIn = (rules: readonly OpensFor[]): boolean =>
  rules.some(({ conditions }) => conditions.some((condition) => 'field' in condition));

/** What the groups and fields in these rules are called, for somebody who sees this much. */
export async function namesIn(
  db: Database | Transaction,
  organisationId: string,
  rules: readonly OpensFor[],
  sees: SeesPeople = SEES_NOBODY,
): Promise<Names> {
  const ids = rules
    .flatMap(({ conditions }) => conditions)
    .flatMap((condition) => ('group' in condition ? [condition.group] : []));
  const found =
    ids.length > 0 && sees.groups
      ? await db
          .select({ id: groups.id, name: groups.name })
          .from(groups)
          .where(and(eq(groups.organisationId, organisationId), inArray(groups.id, ids)))
      : [];
  const named = new Map(found.map(({ id, name }) => [id, name]));
  const asksFields = sees.fields !== 'none' && fieldsIn(rules);
  const { fields } = asksFields
    ? await listOwnFields(db, organisationId, 'person')
    : { fields: [] };
  const closed = new Set(
    fields.filter((one) => sees.fields !== 'all' && !one.managersSee).map(({ id }) => id),
  );
  return (condition) => {
    if ('group' in condition) {
      const name = named.get(condition.group) ?? null;
      return sees.groups ? { state: name === null ? 'gone' : 'there', name } : { state: 'hidden' };
    }
    const isHidden = sees.fields === 'none' || closed.has(condition.field);
    return isHidden ? { state: 'hidden' } : namedField(fields, condition);
  };
}
