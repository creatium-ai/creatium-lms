import 'server-only';
import { ROLES, type ListedPerson, type PersonStatus } from '@open-lms/contracts';
import { fetchPeople } from '../../../../_api/people';
import { onlyTheCursor, problemOf, type ListProblem } from '../../../_list/problem';
import { inviteLine, type InviteLine } from '../_invite/invited-when';
import { lastActiveDay } from './last-active';
import { toApiQuery, type ListState } from './list-state';

/** The names of the first few teams, and how many more there are. */
interface TeamNames {
  names: string[];
  more: number;
}

/** What the list draws for one person. Nothing else about them is sent to the browser. */
export interface PersonRow {
  id: string;
  name: string | null;
  email: string;
  status: PersonStatus;
  /** The strongest first, each once: held over everything or over some teams only. */
  roles: string[];
  /** What to say of the invite they hold; null for everyone who holds none. */
  invite: InviteLine | null;
  /** The teams they are in. */
  teams: TeamNames;
  /** Null when the viewer may not see how this person is doing. */
  learning: Learning | null;
}

export interface Learning {
  /** When they last learned, with its day on the server's clock; null for never. */
  lastActive: { at: string; day: string } | null;
}

export type { ListProblem } from '../../../_list/problem';
export { problemOf } from '../../../_list/problem';

export type ListView =
  | {
      kind: 'people';
      state: ListState;
      people: PersonRow[];
      next: string | null;
      /** The address named a page the API no longer accepts, so this is the first page. */
      recovered: boolean;
    }
  | { kind: 'problem'; state: ListState; problem: ListProblem };

const teamsOf = ({ items, total }: ListedPerson['teams']): TeamNames => ({
  names: items.map(({ name }) => name),
  more: Math.max(0, total - items.length),
});

// A role this build has never heard of comes after those it knows.
const rank = (name: string): number => {
  const at = ROLES.findIndex((role) => role === name);
  return at < 0 ? ROLES.length : at;
};
const rolesOf = ({ roles, unitRoles }: ListedPerson): string[] =>
  [...new Set([...roles, ...unitRoles].map(({ role }) => role))].sort(
    (one, other) => rank(one) - rank(other),
  );

function learningOf(learning: ListedPerson['learning'], now: Date): Learning | null {
  if (learning === null) {
    return null;
  }
  const { lastActiveAt: at } = learning;
  return { lastActive: at === null ? null : { at, day: lastActiveDay(at, now, 'utc') } };
}

const toRow = (person: ListedPerson, now: Date): PersonRow => ({
  id: person.id,
  name: person.displayName,
  email: person.email,
  status: person.status,
  roles: rolesOf(person),
  invite: person.invite && inviteLine(person.invite, now),
  teams: teamsOf(person.teams),
  learning: learningOf(person.learning, now),
});

async function load(state: ListState, recovered: boolean): Promise<ListView> {
  const answer = await fetchPeople(toApiQuery(state));
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    // One moment for the whole page, so every "3 days ago" on it is counted from the same now.
    const now = new Date();
    const people = items.map((person) => toRow(person, now));
    return { kind: 'people', state, people, next: nextCursor, recovered };
  }
  // A page link can go stale (a person was renamed or removed). The first page never does.
  return onlyTheCursor(answer, state.after)
    ? load({ ...state, after: null }, true)
    : { kind: 'problem', state, problem: problemOf(answer) };
}

/** One page of people for the state in the address, or the reason there is none. */
export const loadList = (state: ListState): Promise<ListView> => load(state, false);
