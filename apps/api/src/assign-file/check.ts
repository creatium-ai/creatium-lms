import {
  ASSIGN_FILE_LIMITS,
  type AssignFileCheckResponse,
  type AssignFileNote,
  type AssignFileOutcome,
  type AssignFileRow,
} from '@open-lms/contracts';
import { courseEmailsOn, type Database } from '@open-lms/db';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { assignmentsOf, seenKey } from './assignments.js';
import { type Judged } from './judge.js';
import { readFile } from './lines.js';
import { countsOf, weighLines } from './weigh.js';

const UNUSED = new Set<AssignFileNote>(['keeps_days', 'keeps_end']);
const hasUnusedDay = ({ notes, earlierDue }: Judged): boolean =>
  earlierDue !== null || notes.some((note) => UNUSED.has(note));

const dayOf = (at: Date): string => at.toISOString().slice(0, 'YYYY-MM-DD'.length);

const rowOf = ({ line, person, course, ...rest }: Judged): AssignFileRow => ({
  line: line.line,
  typed: line.typed,
  person: person ? { email: person.email, displayName: person.displayName } : null,
  courseTitle: course?.title ?? null,
  due: rest.due,
  ends: rest.ends,
  earlierDue: rest.earlierDue,
  outcome: rest.outcome,
  ...(rest.reason && { reason: rest.reason }),
  ...(rest.otherLine && { otherLine: rest.otherLine }),
  ...(rest.reason === 'due_after_end' && rest.keptEnd && { endsNow: dayOf(rest.keptEnd) }),
  notes: rest.notes,
});

/**
 * In the order of the file: every refused line, then every one that gives a course back. Of the
 * others every one with a day that is not used, and as many more as there is room for.
 */
function shownOf(judged: readonly Judged[]): Judged[] {
  const those = (...outcomes: AssignFileOutcome[]): Judged[] =>
    judged.filter(({ outcome }) => outcomes.includes(outcome));
  // Nobody is given back a course unseen, and nothing is left out unsaid.
  const always = [...those('refused'), ...those('returns')];
  const others = [...those('new', 'also'), ...those('existing')];
  const plain = others.filter((one) => !hasUnusedDay(one));
  const taken = always.length + others.length - plain.length;
  const fitting = new Set(plain.slice(0, Math.max(0, ASSIGN_FILE_LIMITS.rowsShown - taken)));
  return [...always, ...others.filter((one) => hasUnusedDay(one) || fitting.has(one))];
}

/** What saving this file would do. */
export async function checkAssignFile(
  db: Database,
  organisationId: string,
  raw: RawBody,
): Promise<AssignFileCheckResponse> {
  const bytes = await readUpload(raw, ASSIGN_FILE_LIMITS.bytes);
  const file = readFile(bytes);
  const judged = await weighLines(db, organisationId, file);
  const courseEmails = await courseEmailsOn(db, organisationId);
  const shown = shownOf(judged);
  return {
    encoding: file.encoding,
    ignoredColumns: file.ignoredColumns,
    counts: countsOf(judged),
    daysNotUsed: judged.filter(hasUnusedDay).length,
    courseEmails,
    rows: shown.map(rowOf),
    rowsLeftOut: judged.length - shown.length,
    ...(assignmentsOf(judged).length > 0 && { seen: seenKey(bytes, judged, courseEmails) }),
  };
}
