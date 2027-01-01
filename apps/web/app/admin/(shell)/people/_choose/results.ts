import type { AddResult } from '../groups/_actions/members';
import { GROUP_REASONS } from '../groups/_copy/groups';
import { ADD_PROBLEM, CHOOSE_COPY } from './copy';

/** What became of one person. `again`: sending them once more can end differently. */
export interface Answer {
  id: string;
  kind: 'done' | 'already' | 'failed' | 'unconfirmed';
  why?: string;
  again?: boolean;
}

/** The words for each count. `place` is the course or group, and is named once in a line. */
export interface Words {
  done: (place: string) => string;
  already: (count: number, place: string) => string;
  failed: (place: string) => string;
  unconfirmedNouns: readonly [string, string];
  reviewLabel: string;
}

const after = (word: string, place: string): string => (place ? ` ${word} ${place}` : '');
const alreadyIn = (count: number, place: string): string => {
  const were = count === 1 ? 'was' : 'were';
  return `${were} already in${place ? ` ${place}` : ''}`;
};
export const ADDED: Words = {
  done: (place) => `added${after('to', place)}`,
  already: alreadyIn,
  failed: (place) => `could not be added${after('to', place)}`,
  unconfirmedNouns: ['membership', 'memberships'],
  reviewLabel: CHOOSE_COPY.membershipResults,
};

export function summaryOf(answers: readonly Answer[], words: Words, place: string): string {
  const count = (kind: Answer['kind']): number =>
    answers.filter((answer) => answer.kind === kind).length;
  const said: ((name: string) => string)[] = [];
  const [done, already, failed] = [count('done'), count('already'), count('failed')];
  if (done > 0) {
    said.push((name) => `${done} ${words.done(name)}`);
  }
  if (already > 0) {
    said.push((name) => `${already} ${words.already(already, name)}`);
  }
  if (failed > 0) {
    said.push((name) => `${failed} ${words.failed(name)}`);
  }
  const unconfirmed = count('unconfirmed');
  if (unconfirmed > 0) {
    const noun = words.unconfirmedNouns[unconfirmed === 1 ? 0 : 1];
    said.push((name) => `${unconfirmed} ${noun}${after('in', name)} not confirmed`);
  }
  return `${said.map((part, at) => part(at === 0 ? place : '')).join(', ')}.`;
}

/** One call to a group answers for everyone it was sent; a refused call for all of them alike. */
export function groupAnswers(ids: readonly string[], result: AddResult): Answer[] {
  if (result.kind === 'refused') {
    if (result.reason === 'unconfirmed' || result.reason === 'unreachable') {
      return ids.map((id) => ({ id, kind: 'unconfirmed', why: GROUP_REASONS.unconfirmed }));
    }
    const again = result.reason === 'failed';
    const why = ADD_PROBLEM[result.reason] ?? ADD_PROBLEM.failed;
    return ids.map((id) => ({ id, kind: 'failed', why, again }));
  }
  const { added, alreadyMembers, notAdded } = result.outcome;
  return [
    ...added.map((id): Answer => ({ id, kind: 'done' })),
    ...alreadyMembers.map((id): Answer => ({ id, kind: 'already' })),
    ...notAdded.map(({ personId, reason }): Answer => ({
      id: personId,
      kind: 'failed',
      why: ADD_PROBLEM[reason],
    })),
  ];
}

export const retryIds = (answers: readonly Answer[]): string[] =>
  answers.filter(({ again }) => again).map(({ id }) => id);

/** The answers so far, with the newer one in place of an older. */
export function merged(before: readonly Answer[], after: readonly Answer[]): Answer[] {
  const newer = new Map(after.map((answer) => [answer.id, answer]));
  return before.map((answer) => newer.get(answer.id) ?? answer);
}
