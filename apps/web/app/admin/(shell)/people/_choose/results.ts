import type { AddResult } from '../groups/_actions/members';
import { ADD_PROBLEM, outcomeText } from './copy';
import { canRetry, type Enrolled } from '../../courses/_enrol/rounds';

/** What became of one person. `again`: sending them once more can end differently. */
export interface Answer {
  id: string;
  kind: 'done' | 'already' | 'failed';
  why?: string;
  again?: boolean;
}

export interface Words {
  done: string;
  already: (count: number) => string;
  failed: string;
}

const alreadyIn = (count: number): string => (count === 1 ? 'was already in' : 'were already in');

export const ENROLLED: Words = {
  done: 'enrolled',
  already: alreadyIn,
  failed: 'could not be enrolled',
};
/** With a due date, those who were in already get it too unless they had it. */
export const ENROLLED_WITH_DUE: Words = {
  done: 'enrolled or given this date',
  already: () => 'already had it',
  failed: 'could not be enrolled',
};
export const ADDED: Words = { done: 'added', already: alreadyIn, failed: 'could not be added' };

export function summaryOf(answers: readonly Answer[], words: Words): string {
  const count = (kind: Answer['kind']): number =>
    answers.filter((answer) => answer.kind === kind).length;
  const [done, already, failed] = [count('done'), count('already'), count('failed')];
  const parts = [
    done > 0 && `${done} ${words.done}`,
    already > 0 && `${already} ${words.already(already)}`,
    failed > 0 && `${failed} ${words.failed}`,
  ];
  return `${parts.filter(Boolean).join(', ')}.`;
}

function enrolledAnswer({ userId, outcome, already }: Enrolled): Answer {
  if (outcome === 'enrolled') {
    return { id: userId, kind: already ? 'already' : 'done' };
  }
  const again = canRetry({ userId, outcome });
  return { id: userId, kind: 'failed', why: outcomeText(outcome), again };
}

export const enrolledAnswers = (results: readonly Enrolled[]): Answer[] =>
  results.map(enrolledAnswer);

/** One call to a group answers for everyone it was sent; a refused call for all of them alike. */
export function groupAnswers(ids: readonly string[], result: AddResult): Answer[] {
  if (result.kind === 'refused') {
    const again = result.reason === 'unreachable' || result.reason === 'failed';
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
