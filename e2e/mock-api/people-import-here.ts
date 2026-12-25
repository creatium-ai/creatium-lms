// What a file does to someone who is here already, as apps/api/src/people/import/judge-here.ts
// decides it: the name is replaced, someone is moved out of the one team they have, and a role is added.
import { createHash } from 'node:crypto';
import type { ImportChange, ImportReason, ImportRow, Person, Role } from '@open-lms/contracts';
import { BY_HAND } from './people-rules.ts';
import type { StoredUnit, Tree } from './org-tree-data.ts';

export interface Asked {
  name: string;
  role?: Role;
  unit?: StoredUnit;
}

const isAdmin = (role: string): boolean => role === 'admin' || role === 'it_admin';
/** The pages show both admin roles as one. */
export const holdsRole = ({ roles }: Person, role: Role): boolean =>
  roles.some((held) => held.role === role || (isAdmin(role) && isAdmin(held.role)));

function changesOf(person: Person, { name, role, unit }: Asked, tree: Tree): ImportChange[] {
  const placed = tree.members.filter((member) => member.person.id === person.id);
  const teams = placed.map(({ unitId }) => tree.units.get(unitId)?.name ?? '');
  const roles = person.roles.map((held) => held.role);
  const renamed = name !== '' && name !== person.displayName;
  const moved = unit && !placed.some(({ unitId }) => unitId === unit.id);
  return [
    ...(renamed
      ? [{ what: 'name' as const, from: [person.displayName ?? []].flat(), to: [name] }]
      : []),
    ...(moved ? [{ what: 'team' as const, from: teams, to: [unit.name] }] : []),
    ...(role && !holdsRole(person, role)
      ? [{ what: 'role' as const, from: roles, to: [...roles, role] }]
      : []),
  ];
}

const refused = (reason: ImportReason) => ({ outcome: 'refused' as const, reason });

/** `problem` is what is wrong with the cells themselves. */
export function judgeHere(
  person: Person,
  asked: Asked,
  problem: ImportReason | undefined,
  tree: Tree,
): Pick<ImportRow, 'outcome' | 'reason' | 'changes'> {
  if (person.status === 'deactivated') {
    return refused('deactivated');
  }
  if (problem) {
    return refused(problem);
  }
  const changes = changesOf(person, asked, tree);
  if (changes.length === 0) {
    return { outcome: 'existing' };
  }
  if (person.source !== BY_HAND && changes.some(({ what }) => what === 'name')) {
    return refused('from_directory');
  }
  if (changes.some(({ what, from }) => what === 'team' && from.length > 1)) {
    return refused('several_teams');
  }
  const makesAdmin = asked.role && isAdmin(asked.role) && !holdsRole(person, asked.role);
  return makesAdmin ? refused('admin_role') : { outcome: 'changed', changes };
}

export const keyOf = (rows: readonly ImportRow[]): string =>
  createHash('sha256')
    .update(
      JSON.stringify(
        rows.flatMap(({ email, changes }) => (changes ? [[email.toLowerCase(), changes]] : [])),
      ),
    )
    .digest('hex');

export function placeIn(person: Person, unitId: string, tree: Tree): void {
  const { id, displayName, email, status } = person;
  tree.members.push({ unitId, person: { id, displayName, email, status }, source: BY_HAND });
}

/** Makes the changes a row shows. */
export function changePerson(person: Person, { changes = [] }: ImportRow, tree: Tree): void {
  for (const { what, to } of changes) {
    const last = to.at(-1) ?? '';
    if (what === 'name') {
      person.displayName = last;
    } else if (what === 'role') {
      person.roles.push({ role: last, sources: [BY_HAND] });
      person.invite = null;
    } else {
      const unit = [...tree.units.values()].find(({ name }) => name === last);
      tree.members = tree.members.filter((member) => member.person.id !== person.id);
      placeIn(person, unit?.id ?? '', tree);
    }
  }
}
