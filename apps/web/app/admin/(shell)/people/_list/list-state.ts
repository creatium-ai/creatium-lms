import {
  ANY_ADMIN,
  ANY_MANAGER,
  PeopleQuery,
  type PeopleRoleFilter,
  type PersonStatus,
} from '@open-lms/contracts';
import { asShown, SHOWN_ADMIN } from '../../../../_api/one-admin';
import { readParam, refusedSearch, type AddressParams } from '../../../_list/search-state';

export const PEOPLE_PATH = '/admin/people';
export const IMPORT_PATH = `${PEOPLE_PATH}/import`;
export const PAGE_SIZE = 50;

/** Everything that decides which people the list shows. It lives in the address. */
export interface ListState {
  q: string | null;
  status: PersonStatus | null;
  /** A role, or the value for people who hold none. */
  role: PeopleRoleFilter | null;
  /** The API's cursor for this page; null on the first page. */
  after: string | null;
}

export type { AddressParams } from '../../../_list/search-state';

/** The address asks for a search the API would refuse, so the list shows everyone instead. */
export const searchRefused = (params: AddressParams): boolean =>
  refusedSearch(PeopleQuery.shape.q, params);

type RoleAsked = PeopleRoleFilter | null;
const MANAGER = 'manager' satisfies PeopleRoleFilter;
/** The filter as the page names it: one admin and one manager role, however an address asks. */
function shownFilter(role: RoleAsked): RoleAsked {
  if (role === null || role === ANY_ADMIN) {
    return role && SHOWN_ADMIN;
  }
  return role === ANY_MANAGER ? MANAGER : asShown(role);
}
/** What the API is asked for in its place: whoever holds either of the two. */
export const askedFilter = <T extends RoleAsked>(role: T): T | typeof ANY_ADMIN =>
  role === SHOWN_ADMIN ? ANY_ADMIN : role;
/** In this list a manager of one team is a manager too. The roles page lists those by team. */
const askedHere = (role: RoleAsked): RoleAsked =>
  role === MANAGER ? ANY_MANAGER : askedFilter(role);

export function parseListState(params: AddressParams): ListState {
  const { q, status, role, cursor } = PeopleQuery.shape;
  return {
    q: readParam(q, params.q),
    status: readParam(status, params.status),
    role: shownFilter(readParam(role, params.role)),
    after: readParam(cursor, params.after),
  };
}

function entries(state: ListState, cursorName: string): [string, string][] {
  const all: [string, string | null][] = [
    ['q', state.q],
    ['status', state.status],
    ['role', state.role],
    [cursorName, state.after],
  ];
  return all.filter((entry): entry is [string, string] => entry[1] !== null);
}

/** The address of the list in this state. */
export function listHref(state: ListState): string {
  const query = new URLSearchParams(entries(state, 'after')).toString();
  return query === '' ? PEOPLE_PATH : `${PEOPLE_PATH}?${query}`;
}

/** The query the API is asked with: the same state, one page. */
export function toApiQuery(state: ListState): string {
  return new URLSearchParams([
    ...entries({ ...state, role: askedHere(state.role) }, 'cursor'),
    ['limit', String(PAGE_SIZE)],
  ]).toString();
}

export type Filters = Pick<ListState, 'q' | 'status' | 'role'>;

/** A new search or filter starts again at the first page. */
export function withFilters(state: ListState, change: Partial<Filters>): ListState {
  return { ...state, ...change, after: null };
}

export const hasFilters = (state: ListState): boolean =>
  state.q !== null || state.status !== null || state.role !== null;

/** The same for every page of one search. */
export const filterKey = (state: ListState): string => listHref({ ...state, after: null });
