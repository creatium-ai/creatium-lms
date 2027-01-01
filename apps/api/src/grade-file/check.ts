import {
  GRADE_FILE_LIMITS,
  type GradeFileCheckResponse,
  type GradeFileRow,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { withGrades } from '../progress/course-grades.js';
import { type Judged } from './judge.js';
import { readFile } from './lines.js';
import { correctionsOf, countsOf, seenKey, weighLines, type Book, type Weighed } from './weigh.js';

/** The score that counts now, of everyone the file corrects. */
async function scoresNow(db: Database, { scope }: Book, { course, judged }: Weighed) {
  const ids = judged.flatMap(({ correction }) => correction?.place.enrolmentId ?? []);
  const people = [...new Set(ids)].map((enrolmentId) => ({ enrolmentId }));
  const scored = await withGrades(db, scope.organisationId, course, people);
  const scores = new Map(scored.map((one) => [one.enrolmentId, one.scores]));
  return ({ correction }: Judged): number | null => {
    const theirs = correction && scores.get(correction.place.enrolmentId);
    const score = theirs?.find(({ lessonId }) => lessonId === correction?.place.lessonId);
    return score?.scaled ?? null;
  };
}

const rowOf = (one: Judged, now: number | null): GradeFileRow => ({
  line: one.line.line,
  typed: one.line.typed,
  person: one.person ? { email: one.person.email, displayName: one.person.displayName } : null,
  lessonTitle: one.lesson?.title ?? null,
  now,
  score: one.correction?.score ?? null,
  outcome: one.outcome,
  ...(one.reason && { reason: one.reason }),
  ...(one.otherLine && { otherLine: one.otherLine }),
});

/** What saving this file would do. */
export async function checkGradeFile(
  db: Database,
  book: Book,
  raw: RawBody,
): Promise<GradeFileCheckResponse> {
  const bytes = await readUpload(raw, GRADE_FILE_LIMITS.bytes);
  const { encoding, ignoredColumns, lines } = readFile(bytes);
  const weighed = await weighLines(db, book, lines);
  const { judged } = weighed;
  const nowOf = await scoresNow(db, book, weighed);
  return {
    encoding,
    ignoredColumns,
    counts: countsOf(judged),
    rows: judged.map((one) => rowOf(one, nowOf(one))),
    ...(correctionsOf(judged).length > 0 && { seen: seenKey(bytes, judged) }),
  };
}
