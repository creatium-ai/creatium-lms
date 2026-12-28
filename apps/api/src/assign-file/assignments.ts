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

/**
 * Stands for this file, for exactly what it would assign now and how, and for whether people are
 * emailed about it: an email cannot be taken back.
 */
export const seenKey = (file: Buffer, judged: readonly Judged[], courseEmails: boolean): string =>
  sha256(
    JSON.stringify([
      sha256(file),
      courseEmails,
      judged
        .filter(isWritten)
        .map(({ line, outcome, person, course, due, ends }) => [
          ...[line.line, outcome, person?.id, course?.id],
          ...[due, ends],
        ]),
    ]),
  );
