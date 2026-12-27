import { type Transaction } from '../audit.js';
import { openScene, roleNames } from './change.js';
import {
  changesRefusal,
  lockChanged,
  type ChangeRefusal,
  type ImportedChange,
} from './import-changes.js';
import { type PeopleActor, type PeoplePolicy } from './types.js';

/** `people` decides who may add people, `roles` who may give them roles. */
export interface ImportRules {
  people: PeoplePolicy;
  roles: PeoplePolicy;
}

type Refused = 'not_allowed' | ChangeRefusal;

interface Asked {
  people: readonly { role?: string }[];
  changes: readonly ImportedChange[];
}

// Asked again inside the change: a role can be taken from the caller while the file is read.
export async function mayImport(
  tx: Transaction,
  actor: PeopleActor,
  rules: ImportRules,
  { people, changes }: Asked,
): Promise<Refused | undefined> {
  await lockChanged(tx, actor, changes);
  const mine = await openScene(tx, actor, rules.people);
  if (!mine) {
    return 'not_allowed';
  }
  const refused = changes.length > 0 && (await changesRefusal(mine, rules.people, changes));
  if (refused) {
    return refused;
  }
  return mayGiveRoles(tx, actor, rules, [...people, ...changes]);
}

async function mayGiveRoles(
  tx: Transaction,
  actor: PeopleActor,
  rules: ImportRules,
  given: readonly { role?: string }[],
): Promise<Refused | undefined> {
  const roles = new Set(given.flatMap(({ role }) => role ?? []));
  if (roles.size === 0) {
    return undefined;
  }
  const scene = await openScene(tx, actor, rules.roles);
  if (!scene) {
    return 'not_allowed';
  }
  const { protectedRole, mayAssign } = rules.roles;
  const mine = roleNames(scene.me);
  const all = [...roles].every((role) => role !== protectedRole && mayAssign(mine, role));
  return all ? undefined : 'role_above_actor';
}
