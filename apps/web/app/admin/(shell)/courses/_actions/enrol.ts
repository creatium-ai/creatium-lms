import 'server-only';
import {
  CourseParams,
  EnrolmentParams,
  OwnDueDate,
  PeopleQuery,
  type Person,
} from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { enrolPerson, removeEnrolment } from '../../../../_api/courses';
import { fetchPeople } from '../../../../_api/people';
import { ROUND_SIZE, type Enrolled, type EnrolOutcome } from '../_enrol/rounds';
import { failureOf, type Failure } from './outcome';

/** A person to choose from. `canEnrol` is false for a deactivated one: the API would refuse. */
export interface Candidate {
  id: string;
  name: string;
  email: string;
  canEnrol: boolean;
}

export type SearchResult =
  { kind: 'people'; people: Candidate[]; next: string | null } | (Failure & { restart?: true });
/** `kept`: an enrolment rule or a learning path covers the person, so they are still enrolled. */
export type RemoveResult = { kind: 'done' } | { kind: 'kept' } | Failure;

const SEARCH_PAGE = '25';
const BROKEN = { kind: 'failed', requestId: null } as const;
const Round = z.array(z.guid()).min(1).max(ROUND_SIZE);
const Search = z.strictObject({ q: PeopleQuery.shape.q, after: PeopleQuery.shape.cursor });

const toCandidate = (person: Person): Candidate => ({
  id: person.id,
  name: person.displayName ?? person.email,
  email: person.email,
  canEnrol: person.status !== 'deactivated',
});

/** One page of people to choose from. */
export async function searchPeople(input: unknown): Promise<SearchResult> {
  const search = Search.safeParse(input);
  if (!search.success) {
    return BROKEN;
  }
  const { q, after } = search.data;
  const query = new URLSearchParams({
    ...(q ? { q } : {}),
    ...(after ? { cursor: after } : {}),
    limit: SEARCH_PAGE,
  });
  const answer = await fetchPeople(query.toString());
  if (
    !answer.ok &&
    after &&
    answer.kind === 'invalid' &&
    answer.paths.length > 0 &&
    answer.paths.every((path) => path === 'query.cursor')
  ) {
    return { ...BROKEN, restart: true };
  }
  return answer.ok
    ? { kind: 'people', people: answer.data.items.map(toCandidate), next: answer.data.nextCursor }
    : failureOf(answer);
}

const couldHaveSaved = (failure: ApiFailure): boolean =>
  failure.kind === 'unreadable' ||
  failure.kind === 'error' ||
  (failure.kind === 'unavailable' && failure.reason === 'network');

function outcomeOf(failure: ApiFailure, dated: boolean): EnrolOutcome {
  if (dated && couldHaveSaved(failure)) {
    return 'due_unconfirmed';
  }
  // The page let only a day to come be chosen, so a refused one is past their end.
  if (failure.kind === 'invalid' && failure.paths.includes('body.due.at')) {
    return 'ends_before';
  }
  const { kind } = failureOf(failure);
  // A deactivated person, or now and then a change that gave way to another one.
  return kind === 'conflict' ? 'deactivated' : kind;
}

/**
 * Enrols up to one round of people at once, one answer each. An uncertain dated enrollment must
 * be checked before sending its date again, in case someone else has changed it meanwhile.
 */
export async function enrolRound(
  courseId: unknown,
  userIds: unknown,
  rawDue?: unknown,
): Promise<Enrolled[]> {
  const course = CourseParams.safeParse({ courseId });
  const round = Round.safeParse(userIds);
  const due = OwnDueDate.optional().safeParse(rawDue);
  if (!course.success || !round.success || !due.success) {
    return [];
  }
  return Promise.all(
    round.data.map(async (userId): Promise<Enrolled> => {
      const answer = await enrolPerson(course.data.courseId, userId, due.data);
      if (!answer.ok) {
        return { userId, outcome: outcomeOf(answer, due.data !== undefined) };
      }
      const already = answer.data.changed === false ? ({ already: true } as const) : {};
      return { userId, outcome: 'enrolled', ...already };
    }),
  );
}

/** Takes the course away from one person. */
export async function removeLearner(courseId: unknown, userId: unknown): Promise<RemoveResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  if (!params.success) {
    return BROKEN;
  }
  const answer = await removeEnrolment(params.data.courseId, params.data.userId);
  if (answer.ok) {
    return { kind: answer.data.removedAt === null ? 'kept' : 'done' };
  }
  return failureOf(answer);
}
