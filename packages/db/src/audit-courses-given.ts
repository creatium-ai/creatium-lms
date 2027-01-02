import { count } from './audit-people.js';
import { id, oneOf } from './audit-roles.js';
import { type DueKind, dueKind } from './audit-rules.js';

/** `givenBy` is there when a list of another system gave it, which may take it away again. */
export type EnrolmentGiven = { courseId: string; due?: DueKind; givenBy?: 'list' };

export const enrolmentGiven = ({ courseId, due, givenBy }: EnrolmentGiven): EnrolmentGiven => ({
  courseId: id(courseId),
  ...dueKind(due),
  ...(givenBy && { givenBy: oneOf(['list'] as const, givenBy, 'what gave a course') }),
});

/** UTC days, or `none`. */
export type EnrolmentEnd = { courseId: string; from: string; to: string };

function day(value: unknown): string {
  if (typeof value !== 'string' || !/^(none|\d{4}-\d{2}-\d{2})$/.test(value)) {
    throw new Error('audit: an end of access is recorded by its days only');
  }
  return value;
}

export const enrolmentEnd = ({ courseId, from, to }: EnrolmentEnd): EnrolmentEnd => ({
  courseId: id(courseId),
  from: day(from),
  to: day(to),
});

/**
 * Several courses given to several people in one save: how many of each, and how many enrollments
 * that made. Who got what is in the record of each enrollment.
 */
export type SeveralGiven = { people: string; courses: string; enrolments: string };

export const severalGiven = (given: SeveralGiven): SeveralGiven => ({
  people: count(given.people),
  courses: count(given.courses),
  enrolments: count(given.enrolments),
});

const KEEPERS = ['rule', 'path'] as const;
/** `keptBy` is there when a rule or a learning path still covers the person, who stays enrolled. */
export type EnrolmentTaken = { courseId: string; keptBy?: (typeof KEEPERS)[number] };

/** A request for a course. The reason is for the person, and is in their notification only. */
export type RequestAnswered = { courseId: string };
export const requestAnswered = ({ courseId }: RequestAnswered): RequestAnswered => ({
  courseId: id(courseId),
});

export const enrolmentTaken = ({ courseId, keptBy }: EnrolmentTaken): EnrolmentTaken => ({
  courseId: id(courseId),
  ...(keptBy === undefined ? {} : { keptBy: oneOf(KEEPERS, keptBy, 'what keeps them') }),
});

/** `people`: how many got the date in one change. Each of them has a record of their own too. */
export type DueDatesChanged = { people: string; due?: DueKind };

export const dueDatesChanged = ({ people, due }: DueDatesChanged): DueDatesChanged => ({
  people: count(people),
  ...dueKind(due),
});
