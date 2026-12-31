import { and, eq, inArray, isNull } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { roleAssignments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changePerson, roleNames, type Held, type Scene, type Step } from './change.js';
import { lockHolders } from './holders.js';
import { rolesOf } from './read.js';
import { BY_HAND, rolesLossRefusal } from './roles.js';
import { type Outcome, type PeopleActor, type PeoplePolicy } from './types.js';

type Review = Readonly<Record<string, string | null>>;

/** Read again under the same organization lock used when mappings withdraw kept roles. */
async function refreshRoles(scene: Scene, target: Held): Promise<{ scene: Scene; target: Held }> {
  const { tx, actor, me } = scene;
  const org = actor.organisationId;
  await lockHolders(tx, org);
  const current = await rolesOf(tx, org, [me.row.id, target.row.id]);
  const refresh = (person: Held): Held => ({ ...person, roles: current.get(person.row.id) ?? [] });
  return { scene: { ...scene, me: refresh(me) }, target: refresh(target) };
}

interface Grant {
  role: string;
  id: string;
}

const manualScope = ({ row }: Held) =>
  and(
    eq(roleAssignments.organisationId, row.organisationId),
    eq(roleAssignments.userId, row.id),
    eq(roleAssignments.source, BY_HAND),
    isNull(roleAssignments.orgUnitId),
  );

async function reviewedGrants(
  tx: Transaction,
  target: Held,
  roles: readonly string[],
  review: Review,
): Promise<Grant[] | null> {
  if (roles.length !== Object.keys(review).length) {
    return null;
  }
  const grants = await tx
    .select({ role: roleAssignments.role, id: roleAssignments.id })
    .from(roleAssignments)
    .where(and(manualScope(target), inArray(roleAssignments.role, [...roles])));
  const current = new Map(grants.map(({ role, id }) => [role, id]));
  const matches = roles.every((role) => {
    const expected = review[role];
    return (
      expected !== undefined && (current.get(role) ?? null) === (expected?.toLowerCase() ?? null)
    );
  });
  return matches ? grants : null;
}

function rolesLeft(target: Held, grants: Grant[]): string[] {
  return target.roles
    .filter(
      ({ role, sources }) =>
        sources.some((s) => s !== BY_HAND) || !grants.some((g) => g.role === role),
    )
    .map(({ role }) => role);
}

async function deleteGrants(tx: Transaction, target: Held, grants: Grant[]): Promise<void> {
  const removed = await tx
    .delete(roleAssignments)
    .where(
      and(
        manualScope(target),
        inArray(
          roleAssignments.id,
          grants.map(({ id }) => id),
        ),
      ),
    )
    .returning({ id: roleAssignments.id });
  if (removed.length !== grants.length) {
    throw new Error('Reviewed role grants changed under the person lock');
  }
}

function removeReviewedStep(review: Review): Step {
  return async (before, person) => {
    const { scene, target } = await refreshRoles(before, person);
    const { actor, me, policy, tx } = scene;
    const names = roleNames(me);
    if (!policy.mayAct(names)) {
      return 'not_allowed';
    }
    if (!policy.mayManage(names, roleNames(target))) {
      return 'above_actor';
    }
    const kept = policy.keptRoles;
    if (!kept.every((role) => policy.mayAssign(names, role))) {
      return 'role_above_actor';
    }
    const grants = await reviewedGrants(tx, target, kept, review);
    if (grants === null) {
      return 'kept_roles_changed';
    }
    if (grants.length === 0) {
      return undefined;
    }
    const refused = await rolesLossRefusal(scene, target, rolesLeft(target, grants));
    if (refused) {
      return refused;
    }
    await deleteGrants(tx, target, grants);
    await recordAudit(
      tx,
      actor,
      grants.map(({ role }) => ({
        action: 'role.removed',
        targetId: target.row.id,
        details: { role },
      })),
    );
    return undefined;
  };
}

/** Remove the complete reviewed set of manual grants for the policy's kept roles in one change. */
export function removeReviewedRoles(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  review: Review,
): Promise<Outcome> {
  return changePerson(db, actor, policy, id, removeReviewedStep(review));
}
