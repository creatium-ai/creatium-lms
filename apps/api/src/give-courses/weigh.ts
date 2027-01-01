import { createHash } from 'node:crypto';
import { type GiveCoursesCheckBody, type GiveCoursesCheckResponse } from '@open-lms/contracts';
import {
  courseEmailsOn,
  databaseNow,
  heldAmong,
  listCourseNames,
  peopleById,
  type Assignment,
  type Database,
  type HeldCourse,
  type PersonAndCourse,
} from '@open-lms/db';
import { duePassed } from '../routes/due-errors.js';

export interface Weighed {
  answer: GiveCoursesCheckResponse;
  given: Assignment[];
  /** Who has which of the courses already. */
  kept: PersonAndCourse[];
}

interface Usable {
  people: string[];
  courses: string[];
  isDraft: boolean;
}

const keyOf = ({ userId, courseId }: PersonAndCourse): string => `${userId} ${courseId}`;

/**
 * Those who can have a course, and the courses that people can have. A draft by itself is one of
 * them, as it is when one person is enrolled: they see it once it is published.
 */
async function usableOf(
  db: Database,
  organisationId: string,
  { userIds, courseIds }: GiveCoursesCheckBody,
): Promise<Usable> {
  const people = await peopleById(db, organisationId, userIds);
  const courses = await listCourseNames(db, organisationId);
  const published = new Map(courses.map((one) => [one.id, one.published]));
  const isAlone = courseIds.length === 1;
  return {
    people: userIds.filter((id) => (people.get(id)?.status ?? 'deactivated') !== 'deactivated'),
    courses: courseIds.filter((id) => (isAlone ? published.has(id) : published.get(id) === true)),
    isDraft: isAlone && published.get(courseIds[0]) === false,
  };
}

async function dueAtOf(db: Database, { due }: GiveCoursesCheckBody): Promise<Date | null> {
  const dueAt = due?.kind === 'fixed' ? new Date(due.at) : null;
  if (dueAt && dueAt <= (await databaseNow(db))) {
    throw duePassed();
  }
  return dueAt;
}

const without = (all: readonly string[], some: readonly string[]): string[] => {
  const those = new Set(some);
  return all.filter((id) => !those.has(id));
};

type Held = ReadonlyMap<string, HeldCourse>;

/**
 * Stands for exactly what is saved, for who and what is left out, and for whether people are
 * emailed about it: an email cannot be taken back.
 */
export function seenKey(given: readonly Assignment[], held: Held, about: unknown[]): string {
  const pairs = given.map((one) => [
    ...[one.userId, one.courseId, one.dueAt],
    // Taken away once more after it was saved, it looks the same again. A second try is no new wish.
    held.get(keyOf(one))?.lastRemoval ?? null,
  ]);
  return createHash('sha256')
    .update(JSON.stringify([pairs, about]))
    .digest('hex');
}

/**
 * Holds the choice against the company as it is now. Changes nothing. Whoever has a course, by
 * hand or by a rule, keeps it as it is.
 */
export async function weighChoice(
  db: Database,
  organisationId: string,
  body: GiveCoursesCheckBody,
): Promise<Weighed> {
  const dueAt = await dueAtOf(db, body);
  const { people, courses, isDraft } = await usableOf(db, organisationId, body);
  const pairs = people.flatMap((userId) => courses.map((courseId) => ({ userId, courseId })));
  const rows = await heldAmong(db, organisationId, pairs);
  const held: Held = new Map(rows.map((row) => [keyOf(row), row]));
  const isNew = (pair: PersonAndCourse): boolean => held.get(keyOf(pair))?.removed ?? true;
  const given = pairs
    .filter(isNew)
    .map((pair) => ({ ...pair, dueAt, endsAt: null, endIsNew: false }));
  const kept = pairs.filter((pair) => !isNew(pair));
  const haveIt = kept.map(({ userId }) => userId);
  const peopleLeftOut = without(body.userIds, people);
  const coursesLeftOut = without(body.courseIds, courses);
  const courseEmails = await courseEmailsOn(db, organisationId);
  const answer = {
    ...{ people: people.length, courses: courses.length, new: given.length },
    returns: rows.filter(({ removed }) => removed).length,
    existing: pairs.length - given.length,
    haveIt: body.courseIds.length === 1 ? haveIt : [],
    isDraft,
    ...{ peopleLeftOut, coursesLeftOut, courseEmails },
    ...(given.length > 0 && {
      seen: seenKey(given, held, [peopleLeftOut, coursesLeftOut, courseEmails]),
    }),
  };
  return { answer, given, kept };
}
