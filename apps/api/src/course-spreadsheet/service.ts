import {
  IMPORT_CHANGED_SINCE,
  SPREADSHEET_LIMITS,
  spreadsheetFaultMessage,
  type SpreadsheetFault,
  type SpreadsheetImportResponse,
  type SpreadsheetQuery,
} from '@open-lms/contracts';
import {
  importDrafts,
  type Database,
  type DraftImportResult,
  type PeopleActor,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { refusalOf } from '../people/answer.js';
import { readUpload } from '../people/import/body.js';
import { peoplePolicy } from '../people/policy.js';
import { importKey, seenKey } from './checked.js';
import { readCourses } from './read.js';

const RULES = peoplePolicy('courses.manage');

const faulty = (faults: readonly SpreadsheetFault[]): ApiError =>
  new ApiError(
    'validation_failed',
    'Some lines cannot be used, so nothing was made. Check the file again.',
    faults.slice(0, SPREADSHEET_LIMITS.faultsShown).map((fault) => ({
      path: ['line', fault.line, ...(fault.column ? [fault.column] : [])].join('.'),
      message: spreadsheetFaultMessage(fault),
    })),
  );

function changedSince(): ApiError {
  const message = 'The file or your courses changed since the check, so nothing was made.';
  return new ApiError('conflict', `${message} Check the file again.`, [
    { path: IMPORT_CHANGED_SINCE, message },
  ]);
}

type Refused = Exclude<DraftImportResult['status'], 'made' | 'already_made'>;
const REFUSALS: Record<Refused, () => ApiError> = {
  not_allowed: () => refusalOf('not_allowed'),
  changed_since: changedSince,
  busy: () =>
    new ApiError(
      'conflict',
      'Another change is being made right now. Nothing was made. Try again.',
    ),
};

interface Asked extends SpreadsheetQuery {
  actor: PeopleActor;
}

/** Makes every course of the file as a draft, or none. Sent again, it makes nothing twice. */
export async function importCourses(
  { db, log }: { db: Database; log: Log },
  { actor, send, seen }: Asked,
  raw: RawBody,
): Promise<SpreadsheetImportResponse> {
  const bytes = await readUpload(raw, SPREADSHEET_LIMITS.bytes);
  const { courses, faults } = readCourses(bytes);
  if (faults.length > 0) {
    throw faulty(faults);
  }
  const result = await importDrafts(db, actor, RULES, {
    key: importKey(send, bytes),
    courses: courses.flatMap(({ value }) => value ?? []),
    isSeen: (titles) => seenKey(bytes, titles) === seen,
  });
  if (result.status !== 'made' && result.status !== 'already_made') {
    throw REFUSALS[result.status]();
  }
  const { status: outcome } = result;
  const count = result.status === 'made' ? result.ids.length : result.courses;
  log({
    level: 'info',
    msg: 'courses from a spreadsheet',
    outcome,
    courses: count,
    lessons: courses.reduce((sum, { lessons }) => sum + lessons, 0),
    ...(result.status === 'made' && { courseIds: result.ids }),
  });
  return { outcome, courses: count };
}
