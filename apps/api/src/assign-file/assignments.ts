import { createHash } from 'node:crypto';
import { type Assignment, type PersonAndCourse } from '@open-lms/db';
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

/** Who has the course of their line already. */
export const keptOf = (judged: readonly Judged[]): PersonAndCourse[] =>
  judged.flatMap(({ outcome, person, course }) =>
    outcome === 'existing' && person && course ? [{ userId: person.id, courseId: course.id }] : [],
  );

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');

const KEY_LENGTH = 64;

/**
 * Stands for who has which course once this file is saved. Not for the lines that say so: after a
 * save, a wrong line that comes first can be the one that finds the course there.
 */
function endKey(file: string, judged: readonly Judged[]): string {
  const pairs = judged.flatMap(({ outcome, person, course }) =>
    outcome !== 'refused' && person && course ? [`${person.id} ${course.id}`] : [],
  );
  return sha256(JSON.stringify([file, pairs.sort()]));
}

/**
 * Stands for this file, for exactly what it would assign now and how, and for whether people are
 * emailed about it: an email cannot be taken back. Then for who has which course after it.
 */
export function seenKey(file: Buffer, judged: readonly Judged[], courseEmails: boolean): string {
  const key = sha256(file);
  const written = judged.filter(isWritten).map(({ line, outcome, person, course, ...days }) => [
    ...[line.line, outcome, person?.id, course?.id, days.due, days.ends],
    // Not written, but the check showed them: they say until when, and by when.
    ...[days.keptEnd, days.earlierDue],
    // Taken away once more after it was saved, it looks the same again. A second try is no new wish.
    days.lastRemoval,
  ]);
  return sha256(JSON.stringify([key, courseEmails, written])) + endKey(key, judged);
}

/**
 * For a file with nothing left to assign: whether all that the check showed is there by now. A line
 * that can no longer be used was not saved, though there is nothing left to do for it either.
 */
export const isAllThere = (file: Buffer, judged: readonly Judged[], seen: string): boolean =>
  seen.slice(KEY_LENGTH) === endKey(sha256(file), judged);
