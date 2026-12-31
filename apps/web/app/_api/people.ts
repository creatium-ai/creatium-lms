import 'server-only';
import {
  ADMIN_ROLES,
  PeoplePage,
  Person,
  PersonRoleGiven,
  PersonUnitRoleList,
  type NewPersonBody,
  type PersonChangesBody,
  type Role,
} from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import { callApiFile } from './call-file';
import { SHOWN_ADMIN, withOneAdmin } from './one-admin';

// Read here and nowhere else, so no page has to know that there are two admin roles.
const PersonShown = Person.transform(withOneAdmin);
const RoleGivenShown = PersonRoleGiven.transform(withOneAdmin);
const PageShown = PeoplePage.transform((page) => ({
  ...page,
  items: page.items.map(withOneAdmin),
}));

/** All grants, including those over individual teams, in one CSV file. */
export const fetchRoleAssignmentsCsv = () => callApiFile({ method: 'GET', path: '/roles/export' });

const PEOPLE = '/people';
const one = (id: string): string => `${PEOPLE}/${encodeURIComponent(id)}`;

/** One page of people. `query` is the API's own query string (see the list state). */
export const fetchPeople = (query: string, session?: ApiSession): Promise<ApiResult<PeoplePage>> =>
  callAdminApi({ path: `${PEOPLE}?${query}`, shape: PageShown }, session);

export const fetchPerson = (
  id: string,
  session?: ApiSession,
  reviewRoles = false,
): Promise<ApiResult<Person>> =>
  callAdminApi(
    {
      path: one(id),
      query: reviewRoles ? { roleReview: 'true' } : undefined,
      shape: PersonShown,
    },
    session,
  );

/** The units a person holds a role over. The API answers only people who manage roles. */
export const fetchPersonUnitRoles = (
  id: string,
  session?: ApiSession,
): Promise<ApiResult<PersonUnitRoleList>> =>
  callAdminApi({ path: `${one(id)}/unit-roles`, shape: PersonUnitRoleList }, session);

/** One person for the current request. React caches it, so a page asks once. */
export const loadPerson = cache((id: string): Promise<ApiResult<Person>> =>
  fetchPerson(id, undefined, true),
);

export const createPerson = (
  body: NewPersonBody,
  session?: ApiSession,
): Promise<ApiResult<Person>> =>
  callAdminApi({ method: 'POST', path: PEOPLE, body, shape: PersonShown }, session);

export const updatePerson = (
  id: string,
  changes: PersonChangesBody,
  session?: ApiSession,
): Promise<ApiResult<Person>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body: changes, shape: PersonShown }, session);

export const setPersonActive = (
  id: string,
  active: boolean,
  session?: ApiSession,
): Promise<ApiResult<Person>> =>
  callAdminApi(
    {
      method: 'POST',
      path: `${one(id)}/${active ? 'reactivate' : 'deactivate'}`,
      shape: PersonShown,
    },
    session,
  );

const changeRole = (
  method: 'PUT' | 'DELETE',
  id: string,
  role: Role,
  session?: ApiSession,
  grant?: string,
): Promise<ApiResult<PersonRoleGiven>> =>
  callAdminApi(
    {
      method,
      path: `${one(id)}/roles/${role}`,
      query: grant === undefined ? undefined : { grant },
      shape: RoleGivenShown,
    },
    session,
  );

// Taking away a role the person doesn't hold changes nothing, so both are asked for.
async function removeAdmin(id: string, session?: ApiSession): Promise<ApiResult<PersonRoleGiven>> {
  const [first, second] = ADMIN_ROLES;
  const answer = await changeRole('DELETE', id, first, session);
  return answer.ok ? changeRole('DELETE', id, second, session) : answer;
}

/** Removes both organization-wide manual Admin grants in one reviewed request. */
export const removeReviewedAdmin = (
  id: string,
  adminGrantReview: NonNullable<Person['adminGrantReview']>,
  session?: ApiSession,
): Promise<ApiResult<PersonRoleGiven>> =>
  callAdminApi(
    {
      method: 'POST',
      path: `${one(id)}/roles/remove-admin`,
      body: { adminGrantReview },
      shape: RoleGivenShown,
    },
    session,
  );

/** Gives (`held: true`) or removes an organisation-wide role. */
export function setPersonRole(
  id: string,
  role: Role,
  held: boolean,
  session?: ApiSession,
  grant?: string,
): Promise<ApiResult<PersonRoleGiven>> {
  if (!held && role === SHOWN_ADMIN) {
    return removeAdmin(id, session);
  }
  return changeRole(held ? 'PUT' : 'DELETE', id, role, session, grant);
}
