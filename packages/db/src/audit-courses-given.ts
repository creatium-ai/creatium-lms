import { count } from './audit-people.js';
import { id } from './audit-roles.js';
import { type DueKind, dueKind } from './audit-rules.js';

export type EnrolmentGiven = { courseId: string; due?: DueKind };

export const enrolmentGiven = ({ courseId, due }: EnrolmentGiven): EnrolmentGiven => ({
  courseId: id(courseId),
  ...dueKind(due),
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
