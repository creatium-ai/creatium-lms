import { and, eq, isNull } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { cancelEarlierInvite } from '../invites/end.js';
import { recordInviteChange } from '../invites/link.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { changePerson, roleNames, type Held, type Scene, type Step } from './change.js';
import { isLastActiveHolder, readRolesAlone } from './holders.js';
import { type Outcome, type PeopleActor, type PeoplePolicy } from './types.js';

const { roleAssignments } = schema;

// Only rows with this source are ever removed here.
export const BY_HAND = 'manual';

type Grant = Pick<typeof roleAssignments.$inferInsert, 'userId' | 'role' | 'orgUnitId' | 'source'>;

/** The caller holds the lock on the person, as sending an invite does. */
export async function insertRole(
  tx: Transaction,
  actor: AuditActor,
  grant: Grant,
  issuedInviteId?: string,
): Promise<{ at: Date } | undefined> {
  const [given] = await tx
    .insert(roleAssignments)
    .values({ organisationId: actor.organisationId, ...grant })
    .onConflictDoNothing()
    .returning({ at: roleAssignments.createdAt });
  if (given && (await cancelEarlierInvite(tx, grant.userId, issuedInviteId))) {
    await recordInviteChange(tx, actor, grant.userId);
  }
  return given;
}

export function giveStep(role: string, issuedInviteId?: string): Step {
  return async ({ tx, actor, me, policy }, target) => {
    if (!policy.mayAssign(roleNames(me), role)) {
      return 'role_above_actor';
    }
    if (target.row.status === 'deactivated') {
      return 'deactivated';
    }
    const grant = { userId: target.row.id, role, source: BY_HAND };
    const given = await insertRole(tx, actor, grant, issuedInviteId);
    return given ? { action: 'role.given', targetId: target.row.id, details: { role } } : undefined;
  };
}

export function giveRole(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  role: string,
): Promise<Outcome> {
  return changePerson(db, actor, policy, id, giveStep(role));
}

// Asked only when the person would stop holding the role, not when another source still gives it.
export function roleLossRefusal(
  scene: Scene,
  target: Held,
  role: string,
  withdrawnSource?: string,
): Promise<'own_admin_role' | 'last_holder' | undefined> {
  return rolesLossRefusal(
    scene,
    target,
    roleNames(target).filter((name) => name !== role),
    withdrawnSource,
  );
}

export async function rolesLossRefusal(
  scene: Scene,
  target: Held,
  left: string[],
  withdrawnSource?: string,
): Promise<'own_admin_role' | 'last_holder' | undefined> {
  const { tx, me, policy } = scene;
  if (target.row.id === me.row.id && !policy.canManageRoles(left)) {
    return 'own_admin_role';
  }
  const { keptRoles } = policy;
  const losesThemAll = !left.some((name) => keptRoles.includes(name));
  if (losesThemAll && (await isLastActiveHolder(tx, target, keptRoles, withdrawnSource))) {
    return 'last_holder';
  }
  return undefined;
}

async function deleteManualRole(
  tx: Transaction,
  userId: string,
  role: string,
  grant?: string,
): Promise<boolean> {
  const [removed] = await tx
    .delete(roleAssignments)
    .where(
      and(
        eq(roleAssignments.userId, userId),
        eq(roleAssignments.role, role),
        eq(roleAssignments.source, BY_HAND),
        isNull(roleAssignments.orgUnitId),
        grant === undefined ? undefined : eq(roleAssignments.id, grant),
      ),
    )
    .returning({ id: roleAssignments.id });
  return removed !== undefined;
}

function removeStep(role: string, grant?: string): Step {
  return async (scene, person) => {
    if (!scene.policy.mayAssign(roleNames(scene.me), role)) {
      return 'role_above_actor';
    }
    // A mapping that also gives the role may be going at this moment.
    const target = scene.policy.keptRoles.includes(role)
      ? await readRolesAlone(scene.tx, person)
      : person;
    const sources = target.roles.find((held) => held.role === role)?.sources ?? [];
    if (!sources.includes(BY_HAND)) {
      return undefined;
    }
    const refusal = sources.length === 1 ? await roleLossRefusal(scene, target, role) : undefined;
    if (refusal) {
      return refusal;
    }
    const removed = await deleteManualRole(scene.tx, target.row.id, role, grant);
    if (!removed && grant !== undefined) {
      return 'role_changed';
    }
    return { action: 'role.removed', targetId: target.row.id, details: { role } };
  };
}

export function removeRole(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  asked: string | { role: string; grant: string },
): Promise<Outcome> {
  const { role, grant } = typeof asked === 'string' ? { role: asked, grant: undefined } : asked;
  return changePerson(db, actor, policy, id, removeStep(role, grant));
}
