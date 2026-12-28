import {
  ASSIGN_FILE_LIMITS,
  type AssignFileCheckResponse,
  type AssignFileOutcome,
  type AssignFileRow,
} from '@open-lms/contracts';
import { courseEmailsOn, type Database } from '@open-lms/db';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { type Judged } from './judge.js';
import { readFile } from './lines.js';
import { howMany, weighLines } from './weigh.js';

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
  notes: rest.notes,
});

// Nobody is given back a course unseen, and nothing is left out unsaid.
const ALWAYS_SHOWN: readonly AssignFileOutcome[] = ['refused', 'returns'];
const MAY_BE_LEFT_OUT: readonly AssignFileOutcome[] = ['also', 'new', 'existing'];

function shownOf(judged: readonly Judged[]): Judged[] {
  const those = (outcomes: readonly AssignFileOutcome[]): Judged[] =>
    outcomes.flatMap((outcome) => judged.filter((one) => one.outcome === outcome));
  const always = those(ALWAYS_SHOWN);
  const room = Math.max(0, ASSIGN_FILE_LIMITS.rowsShown - always.length);
  return [...always, ...those(MAY_BE_LEFT_OUT).slice(0, room)];
}

/** What saving this file would do. */
export async function checkAssignFile(
  db: Database,
  organisationId: string,
  raw: RawBody,
): Promise<AssignFileCheckResponse> {
  const file = readFile(await readUpload(raw, ASSIGN_FILE_LIMITS.bytes));
  const judged = await weighLines(db, organisationId, file);
  const shown = shownOf(judged);
  return {
    encoding: file.encoding,
    ignoredColumns: file.ignoredColumns,
    counts: {
      new: howMany(judged, 'new'),
      returns: howMany(judged, 'returns'),
      also: howMany(judged, 'also'),
      existing: howMany(judged, 'existing'),
      refused: howMany(judged, 'refused'),
    },
    courseEmails: await courseEmailsOn(db, organisationId),
    rows: shown.map(rowOf),
    rowsLeftOut: judged.length - shown.length,
  };
}
