import {
  ENROLMENT_LIST_LIMITS,
  type EnrolmentListCheckResponse,
  type EnrolmentListOutcome,
  type EnrolmentListRow,
} from '@open-lms/contracts';
import { courseEmailsOn, type Database } from '@open-lms/db';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { changesOf, isNothing, listKey } from './changes.js';
import { readList } from './read.js';
import { countsOf, weighList, type Weighed } from './weigh.js';

const rowOf = ({ line, person, course, ...rest }: Weighed): EnrolmentListRow => ({
  line: line.line,
  typed: line.typed,
  person: person ? { email: person.email, displayName: person.displayName } : null,
  courseTitle: course?.title ?? null,
  outcome: rest.outcome,
  ...(rest.reason && { reason: rest.reason }),
  ...(rest.otherLine && { otherLine: rest.otherLine }),
  notes: rest.notes,
});

/** Nobody loses a course or gets one back unseen, and nothing is left out unsaid. */
const ALWAYS: readonly EnrolmentListOutcome[] = ['refused', 'removes', 'returns'];
const THEN: readonly EnrolmentListOutcome[] = ['stays', 'new', 'also', 'existing', 'held', 'gone'];

function shownOf(weighed: readonly Weighed[]): Weighed[] {
  const those = (outcomes: readonly EnrolmentListOutcome[]): Weighed[] =>
    outcomes.flatMap((asked) => weighed.filter(({ outcome }) => outcome === asked));
  const always = those(ALWAYS);
  const room = Math.max(0, ENROLMENT_LIST_LIMITS.rowsShown - always.length);
  return [...always, ...those(THEN).slice(0, room)];
}

/** What saving this list would do. */
export async function checkList(
  db: Database,
  organisationId: string,
  raw: RawBody,
): Promise<EnrolmentListCheckResponse> {
  const bytes = await readUpload(raw, ENROLMENT_LIST_LIMITS.bytes);
  const file = readList(bytes);
  const weighed = await weighList(db, organisationId, file);
  const courseEmails = await courseEmailsOn(db, organisationId);
  const shown = shownOf(weighed);
  return {
    format: file.format,
    encoding: file.encoding,
    ignoredColumns: file.ignoredColumns,
    counts: countsOf(weighed),
    courseEmails,
    rows: shown.map(rowOf),
    rowsLeftOut: weighed.length - shown.length,
    ...(!isNothing(changesOf(weighed)) && { seen: listKey(bytes, weighed, courseEmails) }),
  };
}
