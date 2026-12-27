// What the people routes read from the organisation tree, as the real API does: the people a
// manager over units may see (apps/api/src/routes/people.ts), and the roles a person holds over
// units (apps/api/src/routes/people-access.ts).
import type { ListedPerson, Person, PersonTeams, PersonUnitRoleList } from '@open-lms/contracts';
import { MADE, manages, type StoredPerson, type Tree } from './org-tree-data.ts';
import { covers, type Scope } from './org-tree-read.ts';
import { factsOf } from './people-facts.ts';
import { ANY_MANAGER, NO_ROLE } from './people-rules.ts';
import type { MockPerson } from './personas.ts';

const READ = 'people.read';

const asPerson = ({ id, email, displayName, status }: StoredPerson): Person => ({
  id,
  email,
  displayName,
  status,
  hasSignedIn: status !== 'invited',
  source: 'manual',
  roles: [],
  createdAt: MADE,
  updatedAt: MADE,
  deactivatedAt: status === 'deactivated' ? MADE : null,
  // The tree's people hold no invite: they are read here, and invited through the people routes.
  invite: null,
});

/** The units whose people a caller sees: all of them, or those they hold a role over. */
export const unitsOf = (caller: MockPerson): Scope =>
  caller.permissions.includes(READ)
    ? 'all'
    : (caller.unitRoles ?? [])
        .filter(({ permissions }) => permissions.includes(READ))
        .map(({ orgUnitId }) => orgUnitId);

/**
 * The people a caller sees through a role over units: everyone placed in those units and below,
 * once each, or only those of the unit named. Null for a caller who sees everyone, or holds no
 * such role.
 */
export function peopleOverUnits(caller: MockPerson, tree: Tree, only?: string): Person[] | null {
  const units = unitsOf(caller);
  if (units === 'all' || units.length === 0) {
    return null;
  }
  const seen = new Map<string, Person>();
  for (const { unitId, person } of tree.members) {
    const asked = only === undefined || covers(tree, [only], unitId);
    if (asked && covers(tree, units, unitId)) {
      seen.set(person.id, asPerson(person));
    }
  }
  return [...seen.values()];
}

/** The units a person manages that the caller may see. */
const unitsManaged = (tree: Tree, units: Scope, personId: string): string[] =>
  tree.holders
    .filter(({ unitId, person }) => person.id === personId && covers(tree, units, unitId))
    .map(({ unitId }) => unitId);

/** What the role filter leaves as far as roles over units decide it. The rest is `listPeople`'s. */
export function pickedByUnitRole(
  { tree, units }: { tree: Tree; units: Scope },
  people: readonly Person[],
  role: string | undefined,
): readonly Person[] {
  const overUnit = ({ id }: Person): boolean => unitsManaged(tree, units, id).length > 0;
  if (role === NO_ROLE) {
    return people.filter((person) => !overUnit(person));
  }
  return role === ANY_MANAGER
    ? people.filter(
        (person) => overUnit(person) || person.roles.some((held) => held.role === 'manager'),
      )
    : people;
}

/** Makes someone the manager of these units, as another admin would. */
export function letManage(
  tree: Tree,
  people: readonly Person[],
  { id, units }: { id: string; units: readonly string[] },
): void {
  const known: readonly StoredPerson[] = [...people, ...tree.members.map(({ person }) => person)];
  const person = known.find((one) => one.id === id);
  if (person) {
    tree.holders.push(...units.map((unit) => manages(unit, person)));
  }
}

/** The roles one person holds over units, by unit name. */
export function unitRolesOf(tree: Tree, personId: string): PersonUnitRoleList {
  const items = tree.holders
    .filter(({ person }) => person.id === personId)
    .flatMap(({ unitId, roles }) =>
      [...new Set(roles.map(({ role }) => role))].map((role) => ({
        orgUnitId: unitId,
        unitName: tree.units.get(unitId)?.name ?? '',
        role,
        sources: roles.filter((held) => held.role === role).map(({ source }) => source),
      })),
    )
    .sort((a, b) => a.unitName.localeCompare(b.unitName));
  return { items, more: false };
}

const TEAMS_SHOWN = 3;

/** Units as the list gives them: the first few by name, and how many there are. */
function firstTeams(tree: Tree, units: readonly string[]): PersonTeams {
  const teams = [...new Set(units)]
    .map((id) => ({ id, name: tree.units.get(id)?.name ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { items: teams.slice(0, TEAMS_SHOWN), total: teams.length };
}

/** A person as the list gives them: teams they are in and manage, of the caller's, and learning. */
export function listed(tree: Tree, units: Scope, person: Person): ListedPerson {
  const facts = factsOf(person);
  const held = tree.members.filter((member) => member.person.id === person.id);
  const placed = held.length > 0 ? held.map(({ unitId }) => unitId) : facts.units;
  const managed = unitsManaged(tree, units, person.id);
  return {
    ...person,
    teams: firstTeams(
      tree,
      placed.filter((id) => covers(tree, units, id)),
    ),
    unitRoles: managed.length > 0 ? [{ role: 'manager', ...firstTeams(tree, managed) }] : [],
    learning: facts.learning,
  };
}
