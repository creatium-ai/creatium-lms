import { createHash } from 'node:crypto';
import { type EnrolmentListOutcome } from '@open-lms/contracts';
import { type ListChanges, type PersonAndCourse } from '@open-lms/db';
import { type Weighed } from './weigh.js';

const GIVES = new Set<EnrolmentListOutcome>(['new', 'returns', 'also']);

const pairsOf = (weighed: readonly Weighed[]): PersonAndCourse[] =>
  weighed.flatMap(({ person, course }) =>
    person && course ? [{ userId: person.id, courseId: course.id }] : [],
  );

/** What is left to change, once the lines are held against the company. */
export const changesOf = (weighed: readonly Weighed[]): ListChanges => ({
  give: pairsOf(weighed.filter(({ outcome }) => GIVES.has(outcome))).map((pair) => ({
    ...pair,
    ...{ dueAt: null, endsAt: null, endIsNew: false },
  })),
  take: pairsOf(weighed.filter(({ outcome }) => outcome === 'removes')),
});

export const isNothing = ({ give, take }: ListChanges): boolean => give.length + take.length === 0;

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');
const KEY_LENGTH = 64;

/** How a good line leaves things once the list is saved: with the course, without, or as it was. */
function endOf({ line, outcome }: Weighed): string {
  if (line.change === 'add') {
    return 'has';
  }
  return outcome === 'stays' ? 'stays' : 'not by a list';
}

/** Stands for who has which course by this list once it is saved. */
const endKey = (file: string, weighed: readonly Weighed[]): string =>
  sha256(
    JSON.stringify([
      file,
      weighed
        .filter(({ outcome }) => outcome !== 'refused')
        .map((one) => [one.person?.id, one.course?.id, endOf(one)].join(' '))
        .sort(),
    ]),
  );

/**
 * Stands for this file, for exactly what it would change now, and for whether people are emailed.
 * Then for how things are after it, to answer a save that is sent again.
 */
export function listKey(file: Buffer, weighed: readonly Weighed[], courseEmails: boolean): string {
  const key = sha256(file);
  const changed = weighed
    .filter(({ outcome }) => GIVES.has(outcome) || outcome === 'removes')
    .map(({ line, outcome, person, course, notes, lastRemoval }) => [
      ...[line.line, outcome, person?.id, course?.id, notes, lastRemoval],
    ]);
  return sha256(JSON.stringify([key, courseEmails, changed])) + endKey(key, weighed);
}

/** For a list with nothing left to change: whether all that the check showed is so by now. */
export const isAllSo = (file: Buffer, weighed: readonly Weighed[], seen: string): boolean =>
  seen.slice(KEY_LENGTH) === endKey(sha256(file), weighed);
