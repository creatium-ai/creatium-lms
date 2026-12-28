import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../audit.js';
import {
  groupRoleMappings as mappings,
  orgUnits,
  roleAssignments as grants,
  users,
} from '../schema.js';
import { fromMapping, mappingSource } from '../sign-in-groups.js';
import { type Database } from '../sign-in.js';

/** One row per grant, even when two sources give the same role. Null means the file would be incomplete. */
export async function roleAssignmentsForExport(
  db: Database,
  organisationId: string,
  limit: number,
) {
  const rows = await db
    .select({
      name: users.displayName,
      email: users.email,
      status: users.status,
      role: grants.role,
      unitKind: orgUnits.kind,
      unitName: orgUnits.name,
      unitId: grants.orgUnitId,
      source: grants.source,
      groupPath: mappings.groupPath,
    })
    .from(grants)
    .innerJoin(users, eq(users.id, grants.userId))
    .leftJoin(orgUnits, eq(orgUnits.id, grants.orgUnitId))
    // Unlike the person and unit, the source has no foreign key tying it to the company.
    .leftJoin(
      mappings,
      and(
        eq(mappings.organisationId, grants.organisationId),
        eq(grants.source, sql`${mappingSource('')} || ${mappings.id}::text`),
      ),
    )
    .where(eq(grants.organisationId, organisationId))
    .orderBy(grants.role, users.email, orgUnits.name, grants.orgUnitId, grants.source)
    .limit(limit + 1);
  if (rows.length > limit) {
    return null;
  }
  return rows.map((row) => ({
    ...row,
    source: fromMapping(row.source) ? 'idp-group' : row.source,
  }));
}

export const recordRoleExport = (db: Database, actor: AuditActor, rows: number): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, {
      action: 'role.exported',
      targetId: actor.organisationId,
      details: { lines: String(rows) },
    }),
  );
