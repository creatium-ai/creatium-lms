// Several courses for several people at once, as the real API does it (apps/api/src/give-courses).
import { createHash } from 'node:crypto';
import {
  GIVE_COURSES_CHANGED_SINCE,
  GiveCoursesBody,
  GiveCoursesCheckBody,
  type Course,
  type GiveCoursesCheckResponse,
  type OwnDueDate,
  type Person,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Company } from './assign-file.ts';
import { dueProblem } from './due-body.ts';

interface Given {
  person: Person;
  course: Course;
}

const without = (all: readonly string[], some: readonly { id: string }[]): string[] =>
  all.filter((id) => !some.some((one) => one.id === id));

function weigh({ userIds, courseIds, due }: GiveCoursesCheckBody, company: Company) {
  const people = company.people.filter(
    ({ id, status }) => userIds.includes(id) && status !== 'deactivated',
  );
  const courses = company.courses.filter(
    ({ id, published }) => courseIds.includes(id) && (published || courseIds.length === 1),
  );
  const pairs = people.flatMap((person) => courses.map((course) => ({ person, course })));
  const rowOf = ({ person, course }: Given) => company.rowOf(course, person.id);
  const given = pairs.filter((pair) => rowOf(pair)?.removedAt !== null);
  const seen = createHash('sha256')
    .update(JSON.stringify([due, given.map(({ person, course }) => [person.id, course.id])]))
    .digest('hex');
  const check: GiveCoursesCheckResponse = {
    people: people.length,
    courses: courses.length,
    new: given.length,
    returns: given.filter((pair) => rowOf(pair) !== undefined).length,
    existing: pairs.length - given.length,
    haveIt:
      courseIds.length === 1
        ? pairs.filter((pair) => !given.includes(pair)).map(({ person }) => person.id)
        : [],
    isDraft: courseIds.length === 1 && courses.some(({ published }) => !published),
    peopleLeftOut: without(userIds, people),
    coursesLeftOut: without(courseIds, courses),
    courseEmails: false,
    ...(given.length > 0 && { seen }),
  };
  return { check, given };
}

const pastDue = (due: OwnDueDate | undefined): Answer | null =>
  due === undefined ? null : dueProblem(due, false);

export function checkGiveCourses(body: unknown, company: Company): Answer {
  const choice = GiveCoursesCheckBody.safeParse(body);
  if (!choice.success) {
    return failure('validation_failed');
  }
  return pastDue(choice.data.due) ?? { status: 200, body: weigh(choice.data, company).check };
}

export function saveGiveCourses(
  body: unknown,
  company: Company,
  give: (given: Given, due: OwnDueDate | undefined) => void,
): Answer {
  const choice = GiveCoursesBody.safeParse(body);
  if (!choice.success) {
    return failure('validation_failed');
  }
  const { check, given } = weigh(choice.data, company);
  if (check.seen !== choice.data.seen) {
    return failure('conflict', [{ path: GIVE_COURSES_CHANGED_SINCE, message: 'mock' }]);
  }
  given.forEach((one) => give(one, choice.data.due));
  return { status: 200, body: { given: check.new, existing: check.existing } };
}
