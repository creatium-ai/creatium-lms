// Who a person reports to and since when they work here, by the rules of the real API
// (packages/db/src/people/work-write.ts). Only who may change people is told of it.
import {
  DIRECT_MANAGER_PROBLEMS as WHY,
  type Person,
  type PersonChangesBody,
  type WorkDetails,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { State } from './people.ts';

type Given = Pick<PersonChangesBody, 'directManagerId' | 'startDate'>;
export type MockWork = Record<string, Given>;

const EMPTY = { directManagerId: null, startDate: null };
const KEYS = ['directManagerId', 'startDate'] as const;

const workOf = (state: State, id: string) => ({ ...EMPTY, ...state.work?.[id] });

export function shownWork(state: State, personId: string): { work: WorkDetails } {
  const { directManagerId, startDate } = workOf(state, personId);
  const manager = state.people.find(({ id }) => id === directManagerId);
  const shown = ({ id, displayName, email, status }: Person) => ({
    ...{ id, displayName, email },
    status,
  });
  return { work: { directManager: manager ? shown(manager) : null, startDate } };
}

/** Everyone over somebody, from themselves up. */
function above(state: State, from: string): string[] {
  const met: string[] = [];
  let at: string | null = from;
  while (at !== null && !met.includes(at)) {
    met.push(at);
    at = workOf(state, at).directManagerId;
  }
  return met;
}

function problemOf(state: State, personId: string, managerId: string): string | null {
  if (managerId === personId) {
    return WHY.self;
  }
  const manager = state.people.find(({ id }) => id === managerId);
  if (!manager || manager.status === 'deactivated') {
    return WHY.gone;
  }
  return above(state, managerId).includes(personId) ? WHY.loop : null;
}

/** Saves the work of a request, or says why not. Null: there is nothing to refuse. */
export function saveWork(
  state: State,
  personId: string,
  { given, was }: { given: Given; was: Given },
): Answer | null {
  const now = workOf(state, personId);
  const moved = KEYS.filter(
    (key) =>
      given[key] !== undefined &&
      was[key] !== undefined &&
      ![was[key], given[key]].includes(now[key]),
  );
  const isNew = given.directManagerId && given.directManagerId !== now.directManagerId;
  const problem = isNew ? problemOf(state, personId, given.directManagerId ?? '') : null;
  const refused = [...moved, ...(moved.length === 0 && problem ? [problem] : [])];
  if (refused.length > 0) {
    return failure(
      'conflict',
      refused.map((path) => ({ path, message: 'mock' })),
    );
  }
  const filled = Object.fromEntries(
    KEYS.flatMap((key) => (given[key] === undefined ? [] : [[key, given[key]]])),
  );
  state.work = { ...state.work, [personId]: { ...now, ...filled } };
  return null;
}

function splitOff(from: Record<string, unknown>) {
  const { directManagerId, startDate, ...rest } = from;
  return { rest, work: { directManagerId, startDate } as Given };
}

/** The rest of the request, as the other rules read it. */
export function withoutWork(body: unknown) {
  const { was, ...sent } = (body ?? {}) as Record<string, unknown> & {
    was?: Record<string, unknown>;
  };
  const { rest, work: given } = splitOff(sent);
  const seen = splitOff(was ?? {});
  const others = Object.keys(seen.rest).length > 0 ? { was: seen.rest } : {};
  return { rest: { ...rest, ...others }, work: { given, was: seen.work } };
}
