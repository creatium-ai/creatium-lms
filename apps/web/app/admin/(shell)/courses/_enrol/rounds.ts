import { unlessOld } from '../../../../_update/old-page';

/** How many people one request to the web server enrols: small, so a lost one loses little. */
export const ROUND_SIZE = 10;

export type EnrolOutcome =
  | 'enrolled'
  | 'deactivated'
  /** Their access ends before the due date asked for. */
  | 'ends_before'
  /** The person or the course is gone; the API's answer does not say which in a code. */
  | 'gone'
  | 'forbidden'
  | 'signed_out'
  | 'not_enrolled'
  /** The enrolment may have been saved; repeating it could undo someone else's changes. */
  | 'enrolment_unconfirmed'
  | 'due_unconfirmed'
  | 'unreachable'
  | 'failed';

export interface Enrolled {
  userId: string;
  outcome: EnrolOutcome;
  /** Enrolled by hand before this, and nothing changed. Missing when the server does not say. */
  already?: true;
}

export type SendRound = (userIds: string[]) => Promise<Enrolled[]>;

// After one of these every later round would get the same answer.
const STOPS: ReadonlySet<EnrolOutcome> = new Set(['forbidden', 'signed_out']);
// Trying these again can end differently.
const WORTH_RETRYING: ReadonlySet<EnrolOutcome> = new Set([
  'unreachable',
  'failed',
  'deactivated',
  'not_enrolled',
]);

export const canRetry = ({ outcome }: Enrolled): boolean => WORTH_RETRYING.has(outcome);

export const unconfirmedOutcome = (dated: boolean) =>
  dated ? 'due_unconfirmed' : 'enrolment_unconfirmed';

export const isUnconfirmed = (outcome: EnrolOutcome): boolean =>
  outcome === 'due_unconfirmed' || outcome === 'enrolment_unconfirmed';

function roundsOf(userIds: readonly string[]): string[][] {
  const rounds: string[][] = [];
  for (let start = 0; start < userIds.length; start += ROUND_SIZE) {
    rounds.push(userIds.slice(start, start + ROUND_SIZE));
  }
  return rounds;
}

const allWith = (userIds: readonly string[], outcome: EnrolOutcome): Enrolled[] =>
  userIds.map((userId) => ({ userId, outcome }));

async function answersFor(
  round: string[],
  send: SendRound,
  dated: boolean,
): Promise<Enrolled[] | null> {
  const uncertain = unconfirmedOutcome(dated);
  const answers = await unlessOld(send(round), allWith(round, uncertain));
  const byId = new Map(answers?.map((answer) => [answer.userId, answer]));
  return answers && round.map((userId) => byId.get(userId) ?? { userId, outcome: uncertain });
}

/**
 * Enrols people a round at a time and gives every person one answer, whatever happens on the
 * way: a round that gets no answer does not lose the others. Null: the server refused the first
 * round as one of an old page, so there is nothing to tell.
 */
export async function enrolInRounds(
  userIds: readonly string[],
  send: SendRound,
  onProgress: (done: number) => void,
  dated = false,
): Promise<Enrolled[] | null> {
  const results: Enrolled[] = [];
  for (const round of roundsOf(userIds)) {
    const stopped = results.find(({ outcome }) => STOPS.has(outcome));
    const answers = stopped
      ? allWith(round, stopped.outcome)
      : await answersFor(round, send, dated);
    if (answers === null) {
      const left = allWith(userIds.slice(results.length), 'not_enrolled');
      return results.length === 0 ? null : [...results, ...left];
    }
    results.push(...answers);
    onProgress(results.length);
  }
  return results;
}
