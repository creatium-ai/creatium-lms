// The list of another system, as the real API reads it (apps/api/src/enrolment-list): the same
// answers for as much as a test's file needs. Only a CSV file, with its columns in this order.
import { createHash } from 'node:crypto';
import {
  IMPORT_CHANGED_SINCE,
  type Course,
  type EnrolmentListCheckResponse,
  type EnrolmentListOutcome,
  type EnrolmentListRow,
  type Person,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { badFile, judge, type FileCall, type Judged } from './assign-file.ts';
import type { Enrolled } from './courses-data.ts';
import { cellsOf } from './people-import.ts';

export interface ListCall extends FileCall {
  isByList: (row: Enrolled) => boolean;
}

interface Weighed {
  row: EnrolmentListRow;
  person?: Person;
  course?: Course;
}

/** What a line that removes does, by what the same line would find if it added. */
function removalOf({ outcome }: Judged, byList: boolean): EnrolmentListOutcome {
  if (outcome === 'refused') {
    return outcome;
  }
  if (outcome === 'existing') {
    return byList ? 'removes' : 'stays';
  }
  return outcome === 'also' ? 'held' : 'gone';
}

function weighLine(call: ListCall, text: string, line: number): Weighed {
  const [email = '', title = '', change = ''] = cellsOf(text, ',');
  const typed = { email, course: title, change };
  const judged = judge({ line, typed: { email, course: title, due: '', ends: '' } }, call);
  const person = call.people.find((one) => one.email === judged.person?.email);
  const course = call.courses.find((one) => one.title === judged.courseTitle);
  const held = person && course && call.rowOf(course, person.id);
  const { found: _found, outcome, reason, notes, courseTitle } = judged;
  const isRemoval = change === 'remove';
  return {
    person,
    course,
    row: {
      ...{ line, typed, person: judged.person, courseTitle, reason },
      outcome: isRemoval ? removalOf(judged, held !== undefined && call.isByList(held)) : outcome,
      notes: isRemoval ? [] : notes,
    },
  };
}

const GIVES: readonly EnrolmentListOutcome[] = ['new', 'returns', 'also'];
const NONE: EnrolmentListCheckResponse['counts'] = {
  ...{ new: 0, returns: 0, also: 0, existing: 0, refused: 0 },
  ...{ removes: 0, stays: 0, held: 0, gone: 0 },
};

function weigh(call: ListCall) {
  const [first = '', ...rest] = call.text.split(/\r\n|\n/);
  if (first !== 'email,course,change') {
    return null;
  }
  const weighed = rest.flatMap((text, at) => (text === '' ? [] : [weighLine(call, text, at + 2)]));
  const counts = { ...NONE };
  weighed.forEach(({ row }) => (counts[row.outcome] += 1));
  const give = weighed.filter(({ row }) => GIVES.includes(row.outcome));
  const take = weighed.filter(({ row }) => row.outcome === 'removes');
  const seen = createHash('sha256')
    .update(JSON.stringify([call.text, [...give, ...take].map(({ row }) => row)]))
    .digest('hex')
    .repeat(2);
  const check: EnrolmentListCheckResponse = {
    ...{ format: 'csv', encoding: 'utf-8', ignoredColumns: [], counts },
    ...{ courseEmails: call.courseEmails, rows: weighed.map(({ row }) => row), rowsLeftOut: 0 },
    ...(give.length + take.length > 0 && { seen }),
  };
  return { check, give, take };
}

export function checkList(call: ListCall): Answer {
  const list = weigh(call);
  return list ? { status: 200, body: list.check } : badFile();
}

type Change = (person: Person, course: Course) => void;
const each = (lines: readonly Weighed[], change: Change): void =>
  lines.forEach(({ person, course }) => person && course && change(person, course));

export function saveList(
  call: ListCall & { seen: string | null; give: Change; take: Change },
): Answer {
  const list = weigh(call);
  if (!list) {
    return badFile();
  }
  const { counts, seen } = list.check;
  if (seen !== undefined && seen !== call.seen) {
    return failure('conflict', [{ path: IMPORT_CHANGED_SINCE, message: 'mock' }]);
  }
  each(list.give, call.give);
  each(list.take, call.take);
  const unchanged = counts.existing + counts.held + counts.gone;
  const done = { given: list.give.length, taken: list.take.length, unchanged };
  return { status: 200, body: { ...done, stays: counts.stays, leftOut: counts.refused } };
}
