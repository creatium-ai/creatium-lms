import { type AssignFileCheckResponse, type AssignFileOutcome } from '@open-lms/contracts';
import {
  databaseNow,
  heldAmong,
  listCourseNames,
  peopleAt,
  type Database,
  type HeldCourse,
  type PersonAndCourse,
  type PersonHere,
} from '@open-lms/db';
import { dayPlaceIn } from './days.js';
import { courseFinder, type FindCourse } from './find-course.js';
import { judgeAll, type Judged, type Placed } from './judge.js';
import { type AssignLine } from './lines.js';

type People = ReadonlyMap<string, PersonHere>;

/** Finds who and what a line names. The first thing that is wrong with it is enough to say. */
function place(line: AssignLine, people: People, findCourse: FindCourse): Placed {
  const { typed, extra, joined } = line;
  // Half a title can be the title of another course, and then nothing else on the line looks wrong.
  if (extra || (joined && findCourse(joined) !== 'unknown_course')) {
    return { line, reason: 'extra_cells' };
  }
  const person = people.get(typed.email.toLowerCase());
  const found = typed.course === '' ? 'no_course' : findCourse(typed.course);
  const course = typeof found === 'string' ? undefined : found;
  if (!person) {
    return { line, course, reason: typed.email === '' ? 'no_person' : 'unknown_person' };
  }
  if (person.status === 'deactivated') {
    return { line, person, course, reason: 'deactivated' };
  }
  return typeof found === 'string' ? { line, person, reason: found } : { line, person, course };
}

const keyOf = ({ userId, courseId }: PersonAndCourse): string => `${userId} ${courseId}`;

const pairsOf = (placed: readonly Placed[]): PersonAndCourse[] =>
  placed.flatMap(({ person, course }) =>
    person && course ? [{ userId: person.id, courseId: course.id }] : [],
  );

/** Holds every line against the company as it is now. Changes nothing. */
export async function weighLines(
  db: Database,
  organisationId: string,
  lines: readonly AssignLine[],
): Promise<Judged[]> {
  const emails = [...new Set(lines.map(({ typed }) => typed.email.toLowerCase()))];
  const people = await peopleAt(db, organisationId, emails);
  const findCourse = courseFinder(await listCourseNames(db, organisationId));
  const placed = lines.map((line) => place(line, people, findCourse));
  const held = new Map<string, HeldCourse>(
    (await heldAmong(db, organisationId, pairsOf(placed))).map((one) => [keyOf(one), one]),
  );
  return judgeAll(placed, {
    heldOf: ({ person, course }) => held.get(keyOf({ userId: person.id, courseId: course.id })),
    dayPlace: dayPlaceIn(lines.flatMap(({ typed }) => [typed.due, typed.ends])),
    now: await databaseNow(db),
  });
}

type Counts = AssignFileCheckResponse['counts'];

export function countsOf(judged: readonly Judged[]): Counts {
  const howMany = (outcome: AssignFileOutcome): number =>
    judged.filter((one) => one.outcome === outcome).length;
  return {
    new: howMany('new'),
    returns: howMany('returns'),
    also: howMany('also'),
    existing: howMany('existing'),
    refused: howMany('refused'),
  };
}
