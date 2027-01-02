import { NO_ROLE, PeopleQuery, ROLES, type Role } from '@open-lms/contracts';
import { z } from 'zod';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { asShown, SHOWN_ADMIN } from '../../../../_api/one-admin';
import { askedFilter, PAGE_SIZE } from '../../people/_list/list-state';

export const ROLES_PATH = '/admin/roles';
export const COUNT_LIMIT = 100;

/** What can be picked: a role, or the learners, who have none. */
export type RoleChoice = Role | typeof NO_ROLE;

/** Everything that decides what the roles page shows. It lives in the address. */
export interface RolesState {
  /** Whose holders are listed. */
  role: RoleChoice;
  /** The API's cursor for that list; null on the first page. */
  after: string | null;
  /** The unit whose managers are listed, if one was chosen. Only managers have one. */
  unit: string | null;
}

const UnitId = z.guid().toLowerCase();
const RoleName = z.enum([...ROLES, NO_ROLE]);
const FIRST_ROLE: Role = SHOWN_ADMIN;
const MANAGER: Role = 'manager';

/** A manager can be one over a unit alone; the other roles are for the whole organization. */
export const showsUnits = ({ role }: Pick<RolesState, 'role'>): boolean => role === MANAGER;

/** A mistyped address still shows the page: anything the API would refuse is dropped. */
export function parseRolesState(params: AddressParams): RolesState {
  const unit = readParam(UnitId, params.unit);
  // A link from before the roles had one panel names a unit and no role.
  const role = asShown(readParam(RoleName, params.role) ?? (unit ? MANAGER : FIRST_ROLE));
  const after = readParam(PeopleQuery.shape.cursor.unwrap(), params.after);
  return { role, after, unit: showsUnits({ role }) ? unit : null };
}

/** The address of the page in this state. The first role and the first page are left out. */
export function rolesHref(state: RolesState): string {
  const entries: [string, string | null][] = [
    ['role', state.role === FIRST_ROLE ? null : state.role],
    ['after', state.after],
    ['unit', showsUnits(state) ? state.unit : null],
  ];
  const kept = entries.filter((entry): entry is [string, string] => entry[1] !== null);
  const query = new URLSearchParams(kept).toString();
  return query === '' ? ROLES_PATH : `${ROLES_PATH}?${query}`;
}

/** The id of the part of the page that lists who manages one unit, so a link can land on it. */
export const UNIT_MANAGERS_ID = 'managers-over-a-unit';

/**
 * The address of the managers of one unit, or of where a unit is chosen. A link on the page itself
 * keeps the page of the list it is on.
 */
export const unitManagersHref = (unit: string | null, after: string | null = null): string =>
  `${rolesHref({ role: MANAGER, after, unit })}#${UNIT_MANAGERS_ID}`;

const holdersOf = (role: RoleChoice, limit: number, after: string | null): string =>
  new URLSearchParams([
    ['role', askedFilter(role)],
    ...(after === null ? [] : [['cursor', after]]),
    ['limit', String(limit)],
  ]).toString();

/** The people list query for one page of who holds a role, managers of one team among them. */
export function holdersQuery(state: RolesState): string {
  const query = holdersOf(state.role, PAGE_SIZE, state.after);
  return state.role === SHOWN_ADMIN || state.role === NO_ROLE ? query : query + '&roleReview=true';
}

/** The query that counts a role's holders, or the people with none, up to one full page. */
export const countQuery = (role: RoleChoice): string => holdersOf(role, COUNT_LIMIT, null);
