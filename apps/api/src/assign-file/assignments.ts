import { createHash } from 'node:crypto';
import { type Assignment } from '@open-lms/db';
import { type Judged } from './judge.js';
import { instantOf } from './line-days.js';

const isWritten = ({ outcome }: Judged): boolean => outcome !== 'existing' && outcome !== 'refused';

/** What is left to assign, once the lines are held against the company. */
export const assignmentsOf = (judged: readonly Judged[]): Assignment[] =>
  judged.filter(isWritten).flatMap(({ person, course, due, ends, keptEnd }) =>
    person && course
      ? [
          {
            ...{ userId: person.id, courseId: course.id, dueAt: instantOf(due) },
            ...{ endsAt: keptEnd ?? instantOf(ends), endIsNew: ends !== null },
          },
        ]
      : [],
  );

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');

const KEY_LENGTH = 64;

/** Stands for the lines of this file that cannot be used. */
const refusedKey = (file: string, judged: readonly Judged[]): string =>
  sha256(
    JSON.stringify([
      file,
      judged.filter(({ outcome }) => outcome === 'refused').map(({ line }) => line.line),
    ]),
  );

/**
 * Stands for this file, for exactly what it would assign now and how, and for whether people are
 * emailed about it: an email cannot be taken back. Then for the lines that cannot be used.
 */
export function seenKey(file: Buffer, judged: readonly Judged[], courseEmails: boolean): string {
  const key = sha256(file);
  const written = judged.filter(isWritten).map(({ line, outcome, person, course, ...days }) => [
    ...[line.line, outcome, person?.id, course?.id, days.due, days.ends],
    // Not written, but the check showed them: they say until when, and by when.
    ...[days.keptEnd, days.earlierDue],
  ]);
  return sha256(JSON.stringify([key, courseEmails, written])) + refusedKey(key, judged);
}

/**
 * For a file with nothing left to assign: whether all that the check showed is there by now. A line
 * that can no longer be used was not saved, though there is nothing left to do for it either.
 */
export const isAllThere = (file: Buffer, judged: readonly Judged[], seen: string): boolean =>
  seen.slice(KEY_LENGTH) === refusedKey(sha256(file), judged);
