import { and, eq, inArray, like } from 'drizzle-orm';
import { auditUnit } from './audit-roles.js';
import { recordAudit, type AuditActor, type AuditEvent, type Transaction } from './audit.js';
import { type PeopleActor } from './people/types.js';
import { groupRoleMappings as mappings, roleAssignments as grants } from './schema.js';
import { type Database } from './sign-in.js';

const PREFIX = 'idp-group:';

/** Stable across sign-ins, without copying a group name into the list of role holders. */
export const mappingSource = (id: string): string => PREFIX + id;

export const fromMapping = (source: string | null): source is string =>
  source?.startsWith(PREFIX) ?? false;

/** How long a group role counts without a fresh web token, for assistants and manager emails. */
export const GROUP_SIGN_IN_HOURS = 24;

/**
 * Whether a role still counts for an AI assistant. Its token names no groups, so nothing tells it
 * that the person left one: a role from a group is good for a day after they last signed in.
 */
export function countsForAssistant({ source, signedInAt }: Held, now = Date.now()): boolean {
  if (!fromMapping(source)) {
    return true;
  }
  return signedInAt !== null && now - signedInAt.getTime() < GROUP_SIGN_IN_HOURS * 60 * 60 * 1000;
}

type Mapping = typeof mappings.$inferSelect;

interface Person {
  id: string;
  organisationId: string;
}

interface Held {
  source: string | null;
  role: string | null;
  orgUnitId: string | null;
  signedInAt: Date | null;
}

async function wanted(db: Database, person: Person, groups: string[], lock: boolean) {
  const { id: userId, organisationId } = person;
  const query = db
    .select({ id: mappings.id, role: mappings.role, orgUnitId: mappings.orgUnitId })
    .from(mappings)
    .where(and(eq(mappings.organisationId, organisationId), inArray(mappings.groupPath, groups)));
  // An edit or deletion waits until the grants it must withdraw have been written.
  if (lock) {
    query.for('share');
  }
  const matches = groups.length === 0 ? [] : await query;
  return new Map(
    matches.map(({ id, role, orgUnitId }) => {
      const source = mappingSource(id);
      return [source, { organisationId, userId, role, orgUnitId, source }];
    }),
  );
}

function difference<T extends Held>(missing: Awaited<ReturnType<typeof wanted>>, held: T[]) {
  const remove: T[] = [];
  const keep: T[] = [];
  for (const row of held) {
    if (!fromMapping(row.source)) {
      continue;
    }
    const grant = missing.get(row.source);
    if (grant && grant.role === row.role && grant.orgUnitId === row.orgUnitId) {
      missing.delete(row.source);
      keep.push(row);
    } else {
      remove.push(row);
    }
  }
  return { remove, keep, add: [...missing.values()] };
}

// While the sign-in server's clock is ahead of ours, each request of one sign-in seems a bit later.
const SAME_SIGN_IN_MS = 60_000;

/** From before this sign-in. An older token that is still good never takes the time back. */
const isOlder = ({ signedInAt }: Held, signIn: Date | undefined): boolean =>
  signIn !== undefined &&
  (signedInAt === null || signIn.getTime() - signedInAt.getTime() >= SAME_SIGN_IN_MS);

/** `signIn`: when the person signed in. Left out, the times of their roles are not looked at. */
export async function grantsMatch(
  db: Database,
  person: Person,
  groups: string[],
  held: Held[],
  signIn?: Date,
) {
  if (groups.length === 0) {
    return !held.some((row) => fromMapping(row.source));
  }
  const { remove, keep, add } = difference(await wanted(db, person, groups, false), held);
  return remove.length === 0 && add.length === 0 && !keep.some((row) => isOlder(row, signIn));
}

async function recordMappedGrants(
  tx: Transaction,
  actor: AuditActor,
  change: 'given' | 'removed',
  rows: (typeof grants.$inferSelect)[],
): Promise<void> {
  await recordAudit(
    tx,
    actor,
    rows.map(({ userId: targetId, source, role, orgUnitId: unitId }): AuditEvent => {
      const details = { role, mappingId: source.slice(PREFIX.length) };
      return unitId === null
        ? { action: `role.${change}`, targetId, details }
        : { action: `unit.role_${change}`, targetId, details: { ...details, unitId } };
    }),
  );
}

/** Re-read both sides under lock. Only rows actually changed by this transaction are audited. */
export async function syncGroupRoles(
  tx: Transaction,
  person: Person,
  groups: string[],
  signIn?: Date,
): Promise<void> {
  const desired = await wanted(tx, person, groups, true);
  const mine = and(
    eq(grants.organisationId, person.organisationId),
    eq(grants.userId, person.id),
    like(grants.source, mappingSource('%')),
  );
  const held = await tx.select().from(grants).where(mine);
  const { remove, keep, add } = difference(desired, held);
  const system = { organisationId: person.organisationId, id: null, requestId: null };
  if (remove.length > 0) {
    const ids = remove.map((row) => row.id);
    const removed = await tx
      .delete(grants)
      .where(and(mine, inArray(grants.id, ids)))
      .returning();
    await recordMappedGrants(tx, system, 'removed', removed);
  }
  if (add.length > 0) {
    const rows = add.map((grant) => ({ ...grant, signedInAt: signIn }));
    const added = await tx.insert(grants).values(rows).onConflictDoNothing().returning();
    await recordMappedGrants(tx, system, 'given', added);
  }
  const older = keep.filter((row) => isOlder(row, signIn)).map((row) => row.id);
  if (older.length > 0) {
    await tx
      .update(grants)
      .set({ signedInAt: signIn })
      .where(and(mine, inArray(grants.id, older)));
  }
}

export async function finishMappingChange(
  tx: Transaction,
  actor: PeopleActor,
  row: Mapping,
  event: 'created' | 'deleted' | { previous: Mapping },
): Promise<Mapping> {
  // A person may not sign in again for some time. Withdraw the old grants straight away.
  if (event !== 'created') {
    const removed = await tx
      .delete(grants)
      .where(
        and(
          eq(grants.organisationId, actor.organisationId),
          eq(grants.source, mappingSource(row.id)),
        ),
      )
      .returning();
    await recordMappedGrants(tx, actor, 'removed', removed);
  }
  const targetId = row.id;
  const details = { groupPath: row.groupPath, role: row.role, orgUnitId: auditUnit(row.orgUnitId) };
  if (typeof event === 'string') {
    await recordAudit(tx, actor, { action: `group_role_mapping.${event}`, targetId, details });
  } else {
    const { previous } = event;
    await recordAudit(tx, actor, {
      action: 'group_role_mapping.updated',
      targetId,
      details: {
        ...details,
        previousGroupPath: previous.groupPath,
        previousRole: previous.role,
        previousOrgUnitId: auditUnit(previous.orgUnitId),
      },
    });
  }
  return row;
}
