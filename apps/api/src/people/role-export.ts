import { AUDIT_LIMITS } from '@open-lms/contracts';
import {
  recordRoleExport,
  roleAssignmentsForExport,
  type AuditActor,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { toCsv } from '../http/csv.js';

const HEADER = [
  'Name',
  'Email',
  'Status',
  'Role',
  'Scope',
  'Unit',
  'Unit ID',
  'Source',
  'Group path',
];
const SOURCES = new Map([
  ['manual', 'Manual'],
  ['idp-group', 'Sign-in group'],
  ['scim', 'Directory sync'],
  ['bootstrap', 'First setup'],
]);
const SCOPE = { team: 'Team', division: 'Division' };

/** Keep the stored role names so the two admin roles can be told apart. */
export async function roleExport(db: Database, actor: AuditActor): Promise<string> {
  const limit = AUDIT_LIMITS.exportRows;
  const grants = await roleAssignmentsForExport(db, actor.organisationId, limit);
  if (!grants) {
    throw new ApiError('query_too_broad', `One file holds up to ${limit} role assignments.`);
  }
  const csv = toCsv(
    HEADER,
    grants.map((grant) => [
      grant.name,
      grant.email,
      grant.status,
      grant.role,
      grant.unitKind ? SCOPE[grant.unitKind] : 'Company-wide',
      grant.unitName,
      grant.unitId,
      SOURCES.get(grant.source) ?? 'Other',
      grant.groupPath,
    ]),
  );
  await recordRoleExport(db, actor, grants.length);
  return csv;
}
