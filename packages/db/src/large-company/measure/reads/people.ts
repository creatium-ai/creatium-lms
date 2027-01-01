import { type UnitScope } from '../../../unit-scope.js';
import { listGroupsOfPerson } from '../../../groups/index.js';
import { invitesOf } from '../../../invites/index.js';
import { ownValuesOf } from '../../../own-fields/index.js';
import {
  findPerson,
  learningOf,
  listPeople,
  listUnitRolesOf,
  rolesOverUnits,
  teamsOf,
  type PeopleFilter,
} from '../../../people/index.js';
import { type Database } from '../../../sign-in.js';
import { type Read, read } from '../read.js';

const PAGE = 50;
const LIST_BUDGET = 200;

// As `GET /people` puts a page together.
async function peoplePage(db: Database, scope: UnitScope, filter: Partial<PeopleFilter> = {}) {
  const page = await listPeople(db, scope, { limit: PAGE, ...filter });
  const ids = page.people.map(({ id }) => id);
  const invited = page.people.filter(({ status }) => status === 'invited').map(({ id }) => id);
  return [
    page,
    await invitesOf(db, scope.organisationId, invited),
    await teamsOf(db, scope, ids),
    await rolesOverUnits(db, scope, ids),
    await learningOf(db, scope, ids),
  ];
}

// As `GET /people/:id`, with the groups and roles over teams its page also asks for.
async function personPage(db: Database, scope: UnitScope, id: string) {
  const { organisationId } = scope;
  return [
    await findPerson(db, scope, id),
    await learningOf(db, scope, [id]),
    await teamsOf(db, scope, [id]),
    await ownValuesOf(db, organisationId, id, 'all'),
    await listGroupsOfPerson(db, organisationId, id, { limit: PAGE }),
    await listUnitRolesOf(db, organisationId, id),
  ];
}

const list = (name: string, filter: Partial<PeopleFilter>, scope: keyof Scopes = 'everyone') =>
  read(`people: ${name}`, LIST_BUDGET, (db, subjects) => peoplePage(db, subjects[scope], filter));

interface Scopes {
  everyone: UnitScope;
  ofDivision: UnitScope;
  ofTeam: UnitScope;
}

export const PEOPLE_READS: readonly Read[] = [
  list('first page', {}),
  list('a page far in', { after: { sortName: 'rae', id: '00000000-0000-0000-0000-000000000000' } }),
  list('search for a name', { search: 'willow' }),
  list('search for one email', { search: 'person.7777@' }),
  list('search for two letters', { search: 'zz' }),
  list('only deactivated', { status: 'deactivated' }),
  list('only admins', { role: ['admin', 'it_admin'] }),
  list('only managers of teams', { role: 'manager', overUnits: true }),
  list('only those without a role', { noRole: true }),
  list('manager of a division', {}, 'ofDivision'),
  list('manager of a team', {}, 'ofTeam'),
  list('search, manager of a team', { search: 'willow' }, 'ofTeam'),
  read('person: page', 100, (db, { everyone, busy }) => personPage(db, everyone, busy)),
];
