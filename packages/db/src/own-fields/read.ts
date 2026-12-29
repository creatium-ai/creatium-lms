import { createHash } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { auditEvents, ownFields } from '../schema.js';
import { type Database } from '../sign-in.js';
import {
  type OwnFieldAboutName,
  type OwnFieldOption,
  type OwnFieldRow,
  type OwnFieldsInOrder,
} from './types.js';

const { id, about, name, kind, isUnique, managersSee, revision } = ownFields;
const { organisationId: owner, position } = ownFields;

// In the same statement, so a list never comes with the choices of a moment later.
const options = sql<OwnFieldOption[]>`(
  select coalesce(json_agg(json_build_object('id', o.id, 'name', o.name)
    order by o.position, o.id), '[]')
  from own_field_options o
  where o.field_id = own_fields.id and o.organisation_id = own_fields.organisation_id)`;
const columns = { id, about, name, kind, options, isUnique, managersSee, revision };

/**
 * The fields of a company about one thing, in its order. A new order puts them all at places none of
 * them had before, so `order` is another one after each, also when they are put back as they were.
 */
export async function listOwnFields(
  db: Database | Transaction,
  organisationId: string,
  subject: OwnFieldAboutName,
): Promise<OwnFieldsInOrder> {
  const rows = await db
    .select({ field: columns, position })
    .from(ownFields)
    .where(and(eq(owner, organisationId), eq(about, subject)))
    .orderBy(asc(position), asc(id));
  const places = rows.map((row) => [row.field.id, row.position]);
  const order = createHash('sha256').update(JSON.stringify(places)).digest('hex').slice(0, 16);
  return { fields: rows.map(({ field }) => field), order };
}

export const isField = (organisationId: string, fieldId: string) =>
  and(eq(owner, organisationId), eq(id, fieldId));

export async function findOwnField(
  db: Database | Transaction,
  organisationId: string,
  fieldId: string,
): Promise<OwnFieldRow | undefined> {
  const [field] = await db.select(columns).from(ownFields).where(isField(organisationId, fieldId));
  return field;
}

/**
 * Whether a field with this id was deleted. The record of it is written together with the deletion
 * and never goes, unless the company does.
 */
export async function wasDeleted(
  tx: Transaction,
  organisationId: string,
  fieldId: string,
): Promise<boolean> {
  const [record] = await tx
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, 'own_field'),
        eq(auditEvents.targetId, fieldId),
        eq(auditEvents.action, 'own_field.deleted'),
      ),
    )
    .limit(1);
  return record !== undefined;
}
