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
/** The names the pages show. Both admin roles may do the same, so both are Admin. */
const ROLES = new Map<string, string>([
  ['it_admin', 'Admin'],
  ['admin', 'Admin'],
  ['author', 'Creator'],
  ['manager', 'Manager'],
  ['auditor', 'Auditor'],
]);
const SCOPE = { team: 'Team', division: 'Division' };

/** Every line once: someone who holds both admin roles is not listed twice as Admin. */
export async function roleExport(db: Database, actor: AuditActor): Promise<string> {
  const limit = AUDIT_LIMITS.exportRows;
  const grants = await roleAssignmentsForExport(db, actor.organisationId, limit);
  if (!grants) {
    throw new ApiError('query_too_broad', `One file holds up to ${limit} role assignments.`);
  }
  const rows = new Map(
    grants.map((grant) => {
      const row = [
        grant.name,
        grant.email,
        grant.status,
        ROLES.get(grant.role) ?? grant.role,
        grant.unitKind ? SCOPE[grant.unitKind] : 'Company-wide',
        grant.unitName,
        grant.unitId,
        SOURCES.get(grant.source) ?? 'Other',
        grant.groupPath,
      ];
      return [JSON.stringify(row), row] as const;
    }),
  );
  const csv = toCsv(HEADER, [...rows.values()]);
  await recordRoleExport(db, actor, rows.size);
  return csv;
}
