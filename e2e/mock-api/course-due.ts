// Due dates of courses, as apps/api answers them: the earliest of the person's own and each rule's.
import type { Course, DueDate, EnrolmentRule } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { type Enrolled } from './courses-data.ts';
import { dueProblem, notValid, ownDueOf } from './due-body.ts';
import { covered, isCovered, type RuleBook } from './enrolment-rules.ts';

const DAY_MS = 86_400_000;

export const daysFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS).toISOString();

// Everyone here gets a rule when it is made.
function dueByRule({ due, createdAt }: EnrolmentRule): string | null {
  return due.kind === 'relative'
    ? new Date(Date.parse(createdAt) + due.days * DAY_MS).toISOString()
    : ownDueOf(due);
}

/** The enrolment with what holds it and when it is due, as the lists answer it. */
export function withDue(book: RuleBook, courses: readonly Course[], row: Enrolled): Enrolled {
  const byHand = !book.byRule.has(row.enrolmentId);
  const rules = book.rules.filter(
    (rule) =>
      rule.courseId === row.courseId &&
      covered(book.token, rule.target).some(({ id }) => id === row.userId),
  );
  const dates = [byHand ? row.ownDueAt : null, ...rules.map(dueByRule)]
    .filter((at) => at !== null)
    .sort((one, other) => Date.parse(one) - Date.parse(other));
  const dueAt = row.removedAt === null ? (dates[0] ?? null) : null;
  const published = courses.some((course) => course.id === row.courseId && course.published);
  const late = dueAt !== null && row.completedAt === null && Date.parse(dueAt) < Date.now();
  return { ...row, byHand, dueAt, overdue: late && published };
}

/** PATCH of one enrolment: another due date, or none, for someone enrolled by hand. */
export function changeOwnDue(
  book: RuleBook,
  row: Enrolled | undefined,
  due: DueDate | undefined,
): Answer | null {
  const problem = dueProblem(due, false);
  if (problem || due === undefined) {
    return problem;
  }
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  if (book.byRule.has(row.enrolmentId)) {
    return failure('conflict');
  }
  row.ownDueAt = ownDueOf(due);
  return null;
}

interface NewDates {
  due?: DueDate;
  endsAt?: string | null;
  endsAtWas?: string | null;
}

// The end may be set for anyone enrolled. A day that has passed, or falls before a due date, is not one.
function endRefusal(row: Enrolled, { due, endsAt = null, endsAtWas }: NewDates): Answer | null {
  if (endsAtWas !== (row.endsAt ?? null)) {
    return failure('conflict');
  }
  const dueAt = due ? ownDueOf(due) : row.ownDueAt;
  const tooEarly = endsAt !== null && (Date.parse(endsAt) <= Date.now() || (dueAt ?? '') > endsAt);
  return tooEarly ? notValid(due ? 'body.due.at' : 'body.endsAt') : null;
}

/** PATCH of one enrolment: its own due date, the day access ends, or both at once. */
export function changeDates(
  book: RuleBook,
  row: Enrolled | undefined,
  dates: NewDates,
): Answer | null {
  if (dates.endsAt === undefined) {
    return changeOwnDue(book, row, dates.due);
  }
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  const refused = endRefusal(row, dates) ?? (dates.due ? changeOwnDue(book, row, dates.due) : null);
  if (refused === null) {
    row.endsAt = dates.endsAt;
  }
  return refused;
}

/** PATCH of a rule: another due date, or none, for everyone it covers. */
export function changeRuleDue(
  book: RuleBook,
  courseId: string,
  ruleId: string | undefined,
  due: DueDate | undefined,
): Answer {
  const rule = book.rules.find((each) => each.id === ruleId && each.courseId === courseId);
  const problem = dueProblem(due, true);
  if (problem || due === undefined) {
    return problem ?? notValid('body.due');
  }
  if (!rule) {
    return failure('not_found');
  }
  rule.due = due;
  return { status: 200, body: rule };
}

/** Removing by hand takes the person's own due date too. A rule can still hold the enrolment. */
export function removeOwn(book: RuleBook, row: Enrolled): void {
  row.ownDueAt = null;
  if (isCovered(book, row.courseId, row.userId)) {
    book.byRule.add(row.enrolmentId);
  } else {
    row.removedAt ??= new Date().toISOString();
  }
}
