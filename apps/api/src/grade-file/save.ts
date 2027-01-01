import {
  GRADE_FILE_LIMITS,
  IMPORT_CHANGED_SINCE,
  type GradeFileQuery,
  type GradeFileResponse,
} from '@open-lms/contracts';
import { correctByFile, type AuditActor, type Database, type LearningEvent } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { type Judged } from './judge.js';
import { readFile } from './lines.js';
import { correctionsOf, countsOf, isAllThere, seenKey, weighLines, type Book } from './weigh.js';

function changedSince(): ApiError {
  const message = 'Something the file names was changed since the check, so nothing was saved.';
  return new ApiError('conflict', `${message} Check the file again.`, [
    { path: IMPORT_CHANGED_SINCE, message },
  ]);
}

const REFUSALS = {
  changed_since: changedSince,
  busy: () =>
    new ApiError(
      'conflict',
      'Another change is being made right now. Nothing was saved. Try again.',
    ),
};

interface Asked extends GradeFileQuery {
  actor: AuditActor;
  book: Book;
}

/**
 * Corrects every good line of the file in one go, or none. Sent again it finds nothing left to do,
 * so a lost answer can be asked for once more.
 */
export async function saveGradeFile(
  db: Database,
  { actor, book, seen }: Asked,
  raw: RawBody,
): Promise<{ answer: GradeFileResponse; events: LearningEvent[] }> {
  const bytes = await readUpload(raw, GRADE_FILE_LIMITS.bytes);
  const { lines } = readFile(bytes);
  let judged: Judged[] = [];
  const result = await correctByFile(db, actor, book.courseId, async (tx) => {
    ({ judged } = await weighLines(tx, book, lines));
    const given = correctionsOf(judged);
    const isAsShown =
      given.length > 0 ? seenKey(bytes, judged) === seen : isAllThere(bytes, judged, seen);
    return isAsShown ? given : 'changed_since';
  });
  if (result.status !== 'saved') {
    throw REFUSALS[result.status]();
  }
  const { new: corrected, existing, refused: leftOut } = countsOf(judged);
  return { answer: { corrected, existing, leftOut }, events: result.events };
}
