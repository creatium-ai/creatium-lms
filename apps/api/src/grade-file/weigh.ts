import { createHash } from 'node:crypto';
import { type GradeFileCheckResponse, type GradeFileOutcome } from '@open-lms/contracts';
import {
  findGradedCourse,
  peopleAt,
  peopleInBook,
  placesOf,
  type Database,
  type FiledCorrection,
  type GradedCourse,
  type UnitScope,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { judgeAll, type Judged } from './judge.js';
import { type GradeLine } from './lines.js';

/** Whose gradebook the file is for, and who sends it. */
export interface Book {
  scope: UnitScope;
  courseId: string;
  actorId: string | null;
}

export interface Weighed {
  course: GradedCourse;
  judged: Judged[];
}

const keyOf = (enrolmentId: string, lessonId: string): string => `${enrolmentId} ${lessonId}`;

/** Those a file names who are in this gradebook. Nothing says of the others that they exist. */
async function peopleOf(db: Database, book: Book, lines: readonly GradeLine[]) {
  const emails = [...new Set(lines.map(({ typed }) => typed.email.toLowerCase()))];
  const here = await peopleAt(db, book.scope.organisationId, emails);
  const ids = [...new Set([...here.values()].map(({ id }) => id))];
  const enrolments = new Map(
    (await peopleInBook(db, book, ids)).map((one) => [one.userId, one.enrolmentId]),
  );
  return new Map(
    [...here].flatMap(([email, person]) => {
      const enrolmentId = enrolments.get(person.id);
      return enrolmentId === undefined ? [] : [[email, { person, enrolmentId }] as const];
    }),
  );
}

/** Holds every line against the gradebook as it is now. Changes nothing. */
export async function weighLines(
  db: Database,
  book: Book,
  lines: readonly GradeLine[],
): Promise<Weighed> {
  const { scope, courseId, actorId } = book;
  const course = await findGradedCourse(db, scope, courseId);
  if (!course) {
    throw new ApiError('not_found', 'There is no such gradebook');
  }
  const people = await peopleOf(db, book, lines);
  const ids = [...new Set([...people.values()].map(({ enrolmentId }) => enrolmentId))];
  const places = new Map(
    (await placesOf(db, scope.organisationId, ids)).map((place) => [
      keyOf(place.enrolmentId, place.lessonId),
      place,
    ]),
  );
  const judged = judgeAll(lines, {
    ...{ actorId, lessons: course.lessons, people },
    placeOf: (enrolmentId, lessonId) => places.get(keyOf(enrolmentId, lessonId)),
  });
  return { course, judged };
}

/** What is left to correct. */
export const correctionsOf = (judged: readonly Judged[]): FiledCorrection[] =>
  judged.flatMap(({ outcome, person, correction }) =>
    outcome === 'new' && person && correction
      ? [
          {
            ...{ userId: person.id, enrolmentId: correction.place.enrolmentId },
            ...{ attemptId: correction.place.attemptId, seen: correction.place.corrections },
            ...{ score: correction.score, reason: correction.reason },
          },
        ]
      : [],
  );

export function countsOf(judged: readonly Judged[]): GradeFileCheckResponse['counts'] {
  const howMany = (outcome: GradeFileOutcome): number =>
    judged.filter((one) => one.outcome === outcome).length;
  return { new: howMany('new'), existing: howMany('existing'), refused: howMany('refused') };
}

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');
const KEY_LENGTH = 64;

/** Stands for the scores that are there once this file is saved. */
const endKey = (file: Buffer, judged: readonly Judged[]): string =>
  sha256(
    JSON.stringify([
      sha256(file),
      judged.flatMap(({ correction }) =>
        correction ? [`${correction.place.attemptId} ${correction.score}`] : [],
      ),
    ]),
  );

/** Stands for exactly what this file would correct now, and then for what is there after it. */
export const seenKey = (file: Buffer, judged: readonly Judged[]): string =>
  sha256(JSON.stringify([sha256(file), correctionsOf(judged)])) + endKey(file, judged);

/** For a file with nothing left to correct: whether all that the check showed is there by now. */
export const isAllThere = (file: Buffer, judged: readonly Judged[], seen: string): boolean =>
  seen.slice(KEY_LENGTH) === endKey(file, judged);
