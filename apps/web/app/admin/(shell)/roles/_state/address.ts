import { type NO_ROLE, PeopleQuery, ROLES, type Role } from '@open-lms/contracts';
import { z } from 'zod';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { asShown, SHOWN_ADMIN } from '../../../../_api/one-admin';
import { askedFilter, PAGE_SIZE } from '../../people/_list/list-state';

export const ROLES_PATH = '/admin/roles';
export const COUNT_LIMIT = 100;

/** Everything that decides what the roles page shows. It lives in the address. */
export interface RolesState {
  /** The role whose holders are listed. */
  role: Role;
  /** The API's cursor for that list; null on the first page. */
  after: string | null;
  /** The unit whose managers are listed, if one was chosen. */
  unit: string | null;
}

const UnitId = z.guid().toLowerCase();
const RoleName = z.enum(ROLES);
const FIRST_ROLE: Role = SHOWN_ADMIN;

/** A mistyped address still shows the page: anything the API would refuse is dropped. */
export function parseRolesState(params: AddressParams): RolesState {
  const role = asShown(readParam(RoleName, params.role) ?? FIRST_ROLE);
  const after = readParam(PeopleQuery.shape.cursor.unwrap(), params.after);
  return { role, after, unit: readParam(UnitId, params.unit) };
}

/** The address of the page in this state. The first role and the first page are left out. */
export function rolesHref(state: RolesState): string {
  const entries: [string, string | null][] = [
    ['role', state.role === FIRST_ROLE ? null : state.role],
    ['after', state.after],
    ['unit', state.unit],
  ];
  const kept = entries.filter((entry): entry is [string, string] => entry[1] !== null);
  const query = new URLSearchParams(kept).toString();
  return query === '' ? ROLES_PATH : `${ROLES_PATH}?${query}`;
}

/** The id of the part of the page that lists who manages one unit, so a link can land on it. */
export const UNIT_MANAGERS_ID = 'managers-over-a-unit';

/** The address of the managers of one unit, for a link from somewhere else. */
export const unitManagersHref = (unit: string): string =>
  `${rolesHref({ role: FIRST_ROLE, after: null, unit })}#${UNIT_MANAGERS_ID}`;

const holdersOf = (role: Role | typeof NO_ROLE, limit: number, after: string | null): string =>
  new URLSearchParams([
    ['role', askedFilter(role)],
    ...(after === null ? [] : [['cursor', after]]),
    ['limit', String(limit)],
  ]).toString();

/** The people list query for one page of who holds a role across the organisation. */
export const holdersQuery = (state: RolesState): string =>
  holdersOf(state.role, PAGE_SIZE, state.after);

/** The query that counts a role's holders, or the people with none, up to one full page. */
export const countQuery = (role: Role | typeof NO_ROLE): string =>
  holdersOf(role, COUNT_LIMIT, null);
