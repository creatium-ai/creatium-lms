import {
  ADMIN_ROLES,
  ANY_ADMIN,
  ANY_MANAGER,
  NewPersonBody,
  NO_ROLE,
  PeoplePage,
  PeopleQuery,
  Person,
  PersonChangesBody,
  PersonParams,
  PersonReadQuery,
  ROLES,
  type Permission,
  type Role,
} from '@open-lms/contracts';
import { createPerson, findPerson, listPeople, updatePerson, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { overUnits, type Api } from '../http/route.js';
import { listedPeople, onePerson } from '../people/listed.js';
import { inviteSetup } from '../invites/setup.js';
import { shownPerson } from '../invites/shown.js';
import { actorOf, NO_SUCH_PERSON, personOr } from '../people/answer.js';
import { decodeCursor, encodeCursor } from '../people/cursor.js';
import { ownFieldsOf, refuseOwnFields } from '../people/own-fields.js';
import { peoplePolicy } from '../people/policy.js';
import { workFor } from '../people/work.js';
import { type CodeSetup } from '../people/sign-in-code.js';
import { registerPeopleAccessRoutes } from './people-access.js';
import { registerPeopleImportRoutes } from './people-import.js';
import { registerRoleExport } from './role-export.js';
import { findPeopleTool, personTool } from './people-tools.js';

const PERSON_PATH = '/people/:id';
const MANAGE_PEOPLE = 'people.manage';
// Someone who holds it over a unit reads the people in it and below it, and nobody else.
const READ_PEOPLE = overUnits('people.read');

interface RoleFilter {
  role?: Role | readonly Role[];
  overUnits?: boolean;
  noRole?: boolean;
}

function withAdminGrantReview(person: Person): Person {
  const manual = (role: string) =>
    person.roles.find((held) => held.role === role)?.manualGrant ?? null;
  const admins: readonly string[] = ADMIN_ROLES;
  return {
    ...person,
    adminGrantReview: { admin: manual('admin'), itAdmin: manual('it_admin') },
    roles: person.roles.map((held) =>
      admins.includes(held.role) ? { role: held.role, sources: held.sources } : held,
    ),
  };
}

async function personDetail(
  db: Database,
  reader: Parameters<typeof onePerson>[1],
  id: string,
  wantsReview: boolean,
): Promise<Person> {
  const review = wantsReview && reader.principal.permissions.includes('roles.manage');
  const person = await findPerson(db, reader.scope, id, review ? [] : undefined);
  if (!person) {
    throw new ApiError('not_found', NO_SUCH_PERSON);
  }
  const shown = await onePerson(db, reader, person);
  return review ? withAdminGrantReview(shown) : shown;
}

// Three values of the filter are not a role anyone holds.
function roleFilter(role: PeopleQuery['role']): RoleFilter {
  if (role === NO_ROLE) {
    return { noRole: true };
  }
  if (role === ANY_MANAGER) {
    return { role: 'manager', overUnits: true };
  }
  return { role: role === ANY_ADMIN ? ADMIN_ROLES : role };
}

function reviewedRole(query: PeopleQuery, permissions: readonly Permission[]): string | undefined {
  const { role } = query;
  if (
    query.roleReview === 'true' &&
    permissions.includes('roles.manage') &&
    ROLES.some((value) => value === role) &&
    !ADMIN_ROLES.some((value) => value === role)
  ) {
    return role;
  }
  return undefined;
}

function registerListing(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/people',
    access: READ_PEOPLE,
    query: PeopleQuery,
    response: PeoplePage,
    mcp: findPeopleTool,
    handler: async ({ principal, scope, query }) => {
      const filter = {
        search: query.q,
        status: query.status,
        ...roleFilter(query.role),
        limit: query.limit,
        after: query.cursor === undefined ? undefined : decodeCursor(query.cursor),
      };
      const page = await listPeople(
        db(),
        scope,
        filter,
        reviewedRole(query, principal.permissions),
      );
      return {
        items: await listedPeople(db(), { principal, scope }, page.people),
        nextCursor: page.next ? encodeCursor(page.next) : null,
      };
    },
  });
}

function registerPersonReading(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PERSON_PATH,
    access: READ_PEOPLE,
    params: PersonParams,
    query: PersonReadQuery,
    response: Person,
    mcp: personTool,
    handler: ({ principal, scope, params, query }) =>
      personDetail(db(), { principal, scope }, params.id, query.roleReview === 'true'),
  });
}

function registerEditing(api: Api, db: () => Database): void {
  const policy = peoplePolicy(MANAGE_PEOPLE);

  api.route({
    method: 'post',
    path: '/people',
    access: MANAGE_PEOPLE,
    body: NewPersonBody,
    errors: ['company_people_limit'],
    response: Person,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      personOr(await createPerson(db(), actorOf(principal, requestId), policy, body)),
  });

  api.route({
    method: 'patch',
    path: PERSON_PATH,
    access: MANAGE_PEOPLE,
    params: PersonParams,
    body: PersonChangesBody,
    response: Person,
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const outcome = await updatePerson(db(), actor, policy, params.id, body);
      refuseOwnFields(outcome, body);
      const person = await shownPerson(db(), principal.organisationId, outcome);
      return {
        ...person,
        ...(await ownFieldsOf(db(), principal, person.id)),
        ...(await workFor(db(), principal, person.id)),
      };
    },
  });
}

export function registerPeopleRoutes(
  api: Api,
  db: () => Database,
  setup: CodeSetup = inviteSetup(),
): void {
  registerListing(api, db);
  registerPersonReading(api, db);
  registerRoleExport(api, db);
  registerEditing(api, db);
  registerPeopleAccessRoutes(api, db, setup);
  registerPeopleImportRoutes(api, db, setup);
}
