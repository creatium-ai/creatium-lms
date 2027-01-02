// What the mock API knows of a rule for whoever finishes another course. A learner who finishes a
// course in a journey gets nothing here: only the admin's pages need these rules.
import type { Course, EnrolmentRule, Person } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { peopleNow } from './people.ts';

interface Book {
  token: string;
  courses: readonly Course[];
  rules: readonly EnrolmentRule[];
  enrolments: readonly Enrolled[];
}

export const courseIn = ({ courses }: Book, id: string): Course | undefined =>
  courses.find((course) => course.id === id);

export function finishedIn({ token, enrolments }: Book, courseId: string): Person[] {
  const done = new Set(
    enrolments
      .filter((row) => row.courseId === courseId && row.completedAt !== null)
      .map((row) => row.userId),
  );
  return peopleNow(token).filter(({ id }) => done.has(id));
}

/** Whoever is in a course now. */
export function inCourse({ token, enrolments }: Book, courseId: string): Person[] {
  const now = enrolments.filter((row) => row.courseId === courseId && row.removedAt === null);
  const ids = new Set(now.map((row) => row.userId));
  return peopleNow(token).filter(({ id }) => ids.has(id));
}

/** The courses from one to another over the rules, with both ends. */
function wayBetween(book: Book, from: string, to: string, seen: string[] = []): string[] | null {
  if (from === to) {
    return [from];
  }
  for (const { target, courseId } of book.rules) {
    if (target.kind === 'course' && target.afterCourseId === from && !seen.includes(courseId)) {
      const way = wayBetween(book, courseId, to, [...seen, from]);
      if (way) {
        return [from, ...way];
      }
    }
  }
  return null;
}

/** The refusal of a rule that would lead back to its own course, if it does. */
export function circleIn(book: Book, courseId: string, target: { kind: string }): Answer | null {
  if (!('afterCourseId' in target)) {
    return null;
  }
  const way = wayBetween(book, courseId, target.afterCourseId as string);
  const names = way?.concat(courseId).map((id) => ({
    path: id,
    message: courseIn(book, id)?.title ?? '',
  }));
  return names ? failure('course_circle', names) : null;
}
