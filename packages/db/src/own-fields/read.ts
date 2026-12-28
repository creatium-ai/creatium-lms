import { and, asc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type OwnFieldAboutName, type OwnFieldOption, type OwnFieldRow } from './types.js';

const { id, about, name, kind, isUnique, managersSee, revision, organisationId: owner } = ownFields;

// In the same statement, so a list never comes with the choices of a moment later.
const options = sql<OwnFieldOption[]>`(
  select coalesce(json_agg(json_build_object('id', o.id, 'name', o.name)
    order by o.position, o.id), '[]')
  from own_field_options o
  where o.field_id = own_fields.id and o.organisation_id = own_fields.organisation_id)`;
const columns = { id, about, name, kind, options, isUnique, managersSee, revision };

/** The fields of a company about one thing, in its order. */
export const listOwnFields = (
  db: Database | Transaction,
  organisationId: string,
  subject: OwnFieldAboutName,
): Promise<OwnFieldRow[]> =>
  db
    .select(columns)
    .from(ownFields)
    .where(and(eq(owner, organisationId), eq(about, subject)))
    .orderBy(asc(ownFields.position), asc(id));

export async function findOwnField(
  db: Database | Transaction,
  organisationId: string,
  fieldId: string,
): Promise<OwnFieldRow | undefined> {
  const [field] = await db
    .select(columns)
    .from(ownFields)
    .where(and(eq(owner, organisationId), eq(id, fieldId)));
  return field;
}
