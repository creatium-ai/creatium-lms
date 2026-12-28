// What the people list says about a person: their teams, how far their courses are and when they
// last learned. One person has the same teams, and counts the courses (see `person-learning.ts`).
import type { OrgUnitMemberList, Person, PersonLearning } from '@open-lms/contracts';
import { UNITS, type Tree } from './org-tree-data.ts';
import { covers, type Scope } from './org-tree-read.ts';
import { FIXTURES } from './people-data.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

interface Learning {
  done: number;
  given: number;
  /** Null for a person who never learned. */
  daysAgo: number | null;
}

type Someone = Pick<Person, 'id' | 'status'>;

const NOTHING: Learning = { done: 0, given: 0, daysAgo: null };

/** The people whose row has to show something in particular. */
const NAMED: Readonly<Record<string, { units: readonly string[]; learning: Learning }>> = {
  [FIXTURES.plain]: { units: [], learning: { done: 5, given: 6, daysAgo: 0 } },
  [FIXTURES.twoSources]: {
    units: [UNITS.sales, UNITS.support, UNITS.finance, UNITS.web, UNITS.facilities],
    learning: { done: 12, given: 12, daysAgo: 1 },
  },
  [FIXTURES.longName]: {
    units: [UNITS.longName, UNITS.enterprise],
    learning: { done: 0, given: 4, daysAgo: null },
  },
  [FIXTURES.invited]: { units: [UNITS.sales], learning: { ...NOTHING, given: 2 } },
  [FIXTURES.deactivated]: {
    units: [UNITS.operations],
    learning: { done: 3, given: 5, daysAgo: 120 },
  },
};

const USUAL_UNITS = [UNITS.sales, UNITS.support, UNITS.operations, UNITS.engineering] as const;
const MOST_COURSES = 7;
const MOST_DAYS = 40;
/** The number at the end of an invented person's id, so the same person always has the same facts. */
const numberOf = (id: string): number => Number.parseInt(id.slice(-6), 16) || 0;

function usual({ id, status }: Someone): { units: readonly string[]; learning: Learning } {
  const n = numberOf(id);
  const unit = USUAL_UNITS[n % (USUAL_UNITS.length + 1)];
  const given = n % MOST_COURSES;
  const started = status !== 'invited' && given > 0 && n % 4 > 0;
  return {
    units: unit ? [unit] : [],
    learning: started
      ? { done: n % (given + 1), given, daysAgo: (n * n) % MOST_DAYS }
      : { ...NOTHING, given },
  };
}

export interface Facts {
  /** Where they are placed when the organization tree does not place them. */
  units: readonly string[];
  learning: PersonLearning;
}

export function factsOf(person: Someone): Facts {
  const { units, learning } = NAMED[person.id] ?? usual(person);
  const { done, given, daysAgo } = learning;
  const lastActiveAt =
    daysAgo === null ? null : new Date(Date.now() - daysAgo * DAY_MS).toISOString();
  const inProgress = daysAgo === null ? 0 : Math.min(given - done, 1);
  return { units, learning: { done, given, inProgress, lastActiveAt } };
}

/**
 * A page of a unit's people with how each is doing, as the real API adds it: null for a person who
 * is in no unit where the caller reads progress.
 */
export function withLearning(
  { items, nextCursor }: OrgUnitMemberList,
  tree: Tree,
  reach: Scope | null,
): OrgUnitMemberList {
  const reaches = (id: string): boolean =>
    reach === 'all' ||
    (reach !== null &&
      tree.members.some(({ unitId, person }) => person.id === id && covers(tree, reach, unitId)));
  return {
    items: items.map((member) => ({
      ...member,
      learning: reaches(member.id) ? factsOf(member).learning : null,
    })),
    nextCursor,
  };
}
