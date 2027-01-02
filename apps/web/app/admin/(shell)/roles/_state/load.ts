import 'server-only';
import { NO_ROLE, type ListedPerson, type Role } from '@open-lms/contracts';
import type { ApiFailure } from '../../../../_api/admin-call';
import { fetchPeople } from '../../../../_api/people';
import { onlyTheCursor, problemOf, type ListProblem } from '../../../_list/problem';
import { ROLES_IN_ORDER } from '../../people/_copy/roles';
import { countQuery, holdersQuery, showsUnits, type RoleChoice, type RolesState } from './address';
import { hasNoUnits, loadUnit, type UnitView } from './load-unit';

/** How many hold a role, over everything or over one team, as far as one page can tell. */
export interface RoleCount {
  role: Role;
  /** Null when it could not be counted. */
  count: number | null;
  /** True when there are more than the page holds. */
  more: boolean;
}

export type HoldersView =
  | { kind: 'people'; people: ListedPerson[]; next: string | null; recovered: boolean }
  | { kind: 'problem'; problem: ListProblem };

export interface RolesView {
  state: RolesState;
  counts: RoleCount[];
  /** The people with no role: whom the people list shows under Learners. */
  learners: Omit<RoleCount, 'role'>;
  holders: HoldersView;
  /** Null when no unit was chosen. */
  unit: UnitView | null;
  /** True when there is no unit to choose, so the picker has nothing to offer. */
  noUnits: boolean;
}

async function countOf<R extends RoleChoice>(role: R) {
  const answer = await fetchPeople(countQuery(role));
  return answer.ok
    ? { role, count: answer.data.items.length, more: answer.data.nextCursor !== null }
    : { role, count: null, more: false };
}

async function holdersOf(state: RolesState, recovered = false): Promise<HoldersView> {
  const answer = await fetchPeople(holdersQuery(state));
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    return { kind: 'people', people: items, next: nextCursor, recovered };
  }
  return retryFirstPage(answer, state);
}

// A page link can go stale (a holder was renamed or removed). The first page never does.
function retryFirstPage(
  failure: ApiFailure,
  state: RolesState,
): Promise<HoldersView> | HoldersView {
  return onlyTheCursor(failure, state.after)
    ? holdersOf({ ...state, after: null }, true)
    : { kind: 'problem', problem: problemOf(failure) };
}

/** The managers of a unit are read only where they are shown. */
async function unitsOf(state: RolesState): Promise<Pick<RolesView, 'unit' | 'noUnits'>> {
  if (!showsUnits(state)) {
    return { unit: null, noUnits: false };
  }
  // A chosen unit is proof that there is one.
  return state.unit === null
    ? { unit: null, noUnits: await hasNoUnits() }
    : { unit: await loadUnit(state.unit), noUnits: false };
}

/** Everything the roles page shows, read in parallel. */
export async function loadRoles(state: RolesState): Promise<RolesView> {
  const [counts, learners, holders, units] = await Promise.all([
    Promise.all(ROLES_IN_ORDER.map(countOf)),
    countOf(NO_ROLE),
    holdersOf(state),
    unitsOf(state),
  ]);
  // The address named a page that is gone, so what is shown is the first.
  const recovered = holders.kind === 'people' && holders.recovered;
  const shown = recovered ? { ...state, after: null } : state;
  return { state: shown, counts, learners, holders, ...units };
}
