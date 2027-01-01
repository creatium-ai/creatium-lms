// Assigning courses from a CSV file, as the real API does it (apps/api/src/assign-file): the same
// answers and reasons, for as much as a test's file needs. Dates are read as 2027-01-14 only.
import { createHash } from 'node:crypto';
import {
  endOfDay,
  IMPORT_CHANGED_SINCE,
  type AssignFileCheckResponse,
  type AssignFileOutcome,
  type AssignFileReason,
  type AssignFileRow,
  type Course,
  type Person,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { cellsOf } from './people-import.ts';

const HEADINGS = {
  email: 'email',
  course: 'course',
  due: 'due date',
  ends: 'access ends',
} as const;
type Typed = AssignFileRow['typed'];
export interface FileLine {
  line: number;
  typed: Typed;
}

export interface Company {
  people: readonly Person[];
  courses: readonly Course[];
  rowOf: (course: Course, userId: string) => Enrolled | undefined;
}

export interface Assigned {
  person: Person;
  course: Course;
  due: string | null;
  ends: string | null;
}
export type Judged = AssignFileRow & { found?: Assigned };

function linesOf(text: string): { lines: FileLine[]; ignored: string[] } | null {
  const [first = '', ...rest] = text.replace(/^\uFEFF/, '').split(/\r\n|\n/);
  const names = cellsOf(first, ',').map((name) => name.toLowerCase());
  if (!names.includes('email') || !names.includes('course')) {
    return null;
  }
  const lines = rest.flatMap((whole, at): FileLine[] => {
    const cells = cellsOf(whole, ',');
    const cell = (name: string): string => cells[names.indexOf(name)] ?? '';
    const typed = {
      email: cell(HEADINGS.email),
      course: cell(HEADINGS.course),
      due: cell(HEADINGS.due),
      ends: cell(HEADINGS.ends),
    };
    return whole.trim() === '' ? [] : [{ line: at + 2, typed }];
  });
  const known = Object.values<string>(HEADINGS);
  return { lines, ignored: names.filter((name) => !known.includes(name)) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_LENGTH = 'YYYY-MM-DD'.length;
const isPast = (day: string): boolean => Date.parse(endOfDay(day)) <= Date.now();

/** Why a cell is no day that can be saved. An empty one asks for nothing. */
function badDay<Bad, Passed>(day: string, bad: Bad, passed: Passed): Bad | Passed | undefined {
  if (day === '') {
    return undefined;
  }
  if (!DAY.test(day)) {
    return bad;
  }
  return isPast(day) ? passed : undefined;
}

/** `endsNow`: the day their access ends already. It stays, so that of the file does not matter. */
const badDays = ({ due, ends }: Typed, endsNow?: string): AssignFileReason | undefined =>
  badDay(due, 'bad_due', 'due_passed') ??
  badDay(ends, 'bad_end', endsNow ? undefined : 'end_passed') ??
  (due && due > (endsNow ?? (ends || due)) ? 'due_after_end' : undefined);

function courseOf(typed: string, courses: readonly Course[]): Course | AssignFileReason {
  if (typed === '') {
    return 'no_course';
  }
  const titled = courses.filter(({ title }) => title.toLowerCase() === typed.toLowerCase());
  const found = titled.length > 0 ? titled : courses.filter(({ id }) => typed.endsWith(id));
  return found.length > 1 ? 'ambiguous_course' : (found[0] ?? 'unknown_course');
}

function outcomeOf(row: Enrolled | undefined): AssignFileOutcome {
  if (!row) {
    return 'new';
  }
  if (row.removedAt !== null) {
    return 'returns';
  }
  return row.byHand ? 'existing' : 'also';
}

function personOf(typed: string, people: readonly Person[]): Person | AssignFileReason {
  const person = people.find(({ email }) => email === typed.toLowerCase());
  if (!person) {
    return typed === '' ? 'no_person' : 'unknown_person';
  }
  return person.status === 'deactivated' ? 'deactivated' : person;
}

type Row = Pick<AssignFileRow, 'line' | 'typed' | 'person' | 'courseTitle'>;
const EMPTY = { due: null, ends: null, earlierDue: null, notes: [] };
const refused = (row: Row, reason: AssignFileReason): Judged => ({
  ...{ ...row, ...EMPTY, outcome: 'refused', reason },
});

/** Why the days of a line cannot be saved. An end they have already stays, and is the one that counts. */
function refusedDays(row: Row, held: Enrolled | undefined): Judged | null {
  const endsNow = held?.removedAt === null ? held.endsAt?.slice(0, DAY_LENGTH) : undefined;
  const reason = badDays(row.typed, endsNow);
  if (!reason) {
    return null;
  }
  if (reason !== 'due_after_end' || !endsNow) {
    return refused(row, reason);
  }
  return { ...refused(row, reason), endsNow, notes: isPast(endsNow) ? ['access_ended'] : [] };
}

/** A line whose person and course are found. */
function assign(row: Row, person: Person, course: Course, held: Enrolled | undefined): Judged {
  const outcome = outcomeOf(held);
  if (outcome === 'existing') {
    return { ...row, ...EMPTY, outcome };
  }
  const { typed } = row;
  const bad = refusedDays(row, held);
  if (bad) {
    return bad;
  }
  const days = { due: typed.due || null, ends: typed.ends || null };
  const notes: AssignFileRow['notes'] = [
    ...(course.published ? [] : ['not_published' as const]),
    ...(person.status === 'invited' ? ['not_signed_in' as const] : []),
  ];
  return { ...row, ...days, earlierDue: null, outcome, notes, found: { person, course, ...days } };
}

export function judge({ line, typed }: FileLine, { people, courses, rowOf }: Company): Judged {
  const person = personOf(typed.email, people);
  const course = courseOf(typed.course, courses);
  const row: Row = {
    line,
    typed,
    person:
      typeof person === 'string' ? null : { email: person.email, displayName: person.displayName },
    courseTitle: typeof course === 'string' ? null : course.title,
  };
  if (typeof person === 'string') {
    return refused(row, person);
  }
  return typeof course === 'string'
    ? refused(row, course)
    : assign(row, person, course, rowOf(course, person.id));
}

/** The same person and course on a later line. */
function withoutTwice(judged: readonly Judged[]): Judged[] {
  const seen = new Map<string, number>();
  return judged.map((row) => {
    const key = `${row.person?.email} ${row.courseTitle}`;
    const before = seen.get(key);
    if (row.outcome === 'refused') {
      return row;
    }
    if (before !== undefined) {
      const { found: _found, ...rest } = row;
      return { ...rest, outcome: 'refused', reason: 'duplicate', otherLine: before, notes: [] };
    }
    seen.set(key, row.line);
    return row;
  });
}

const ORDER: readonly (readonly AssignFileOutcome[])[] = [
  ['refused'],
  ['returns'],
  ['new', 'also'],
  ['existing'],
];

function weigh(text: string, company: Company, courseEmails: boolean) {
  const file = linesOf(text);
  if (file === null) {
    return null;
  }
  const judged = withoutTwice(file.lines.map((line) => judge(line, company)));
  const howMany = (outcome: AssignFileOutcome): number =>
    judged.filter((row) => row.outcome === outcome).length;
  const given = judged.flatMap(({ found }) => found ?? []);
  const seen = createHash('sha256')
    .update(JSON.stringify([text, given.map(({ person, course }) => [person.id, course.id])]))
    .digest('hex')
    .repeat(2);
  const check: AssignFileCheckResponse = {
    encoding: 'utf-8',
    ignoredColumns: file.ignored,
    counts: {
      new: howMany('new'),
      returns: howMany('returns'),
      also: howMany('also'),
      existing: howMany('existing'),
      refused: howMany('refused'),
    },
    daysNotUsed: 0,
    courseEmails,
    rows: ORDER.flatMap((outcomes) =>
      judged
        .filter((row) => outcomes.includes(row.outcome))
        .map(({ found: _found, ...row }) => row),
    ),
    rowsLeftOut: 0,
    ...(given.length > 0 && { seen }),
  };
  return { check, given };
}

export const badFile = (): Answer =>
  failure('validation_failed', [{ path: 'file.columns', message: 'mock' }]);

/** The answer for a quote that nothing closes. No cell of a test's file goes over two lines. */
function openQuote(text: string): Answer | null {
  const at = text.split(/\r\n|\n/).findIndex((line) => (line.split('"').length - 1) % 2 === 1);
  const detail = { path: 'file.quotes', message: 'mock', line: at + 1 };
  return at === -1 ? null : failure('validation_failed', [detail]);
}

export interface FileCall extends Company {
  text: string;
  courseEmails: boolean;
}

export function checkAssignFile(call: FileCall): Answer {
  const file = weigh(call.text, call, call.courseEmails);
  return openQuote(call.text) ?? (file ? { status: 200, body: file.check } : badFile());
}

export function saveAssignFile(
  call: FileCall & { seen: string | null; assign: (given: Assigned) => void },
): Answer {
  const file = weigh(call.text, call, call.courseEmails);
  if (!file) {
    return badFile();
  }
  const { counts, seen } = file.check;
  if (file.given.length > 0 && seen !== call.seen) {
    return failure('conflict', [{ path: IMPORT_CHANGED_SINCE, message: 'mock' }]);
  }
  file.given.forEach(call.assign);
  const { new: assigned, returns: returned, also, existing, refused: leftOut } = counts;
  return { status: 200, body: { assigned, returned, also, existing, leftOut } };
}
