import { createHash } from 'node:crypto';
import { z } from 'zod';
import { reportPosition, type Database, type ReportPosition } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';

// Names and titles stay out of the address: only the ids of the last line, and a mark that
// tells whether it still stands where it stood.
const LastLine = z.tuple([z.guid(), z.guid(), z.string().regex(/^[0-9a-f]{16}$/)]);

const markOf = ({ userId, courseId, sortName, title }: ReportPosition): string =>
  createHash('sha256')
    .update(JSON.stringify([userId, courseId, sortName, title]))
    .digest('hex')
    .slice(0, 16);

export const reportCursor = (next: ReportPosition | null): string | null =>
  encodeCursor(next && [next.userId, next.courseId, markOf(next)]);

/** Where the list goes on. Refused once that line moved or cannot be found, so none is left out. */
export async function reportPlaceOf(
  db: Database,
  organisationId: string,
  cursor: string | undefined,
): Promise<ReportPosition | undefined> {
  const last = decodeCursor(LastLine, cursor);
  if (last === undefined) {
    return undefined;
  }
  const [userId, courseId, mark] = last;
  const place = await reportPosition(db, organisationId, { userId, courseId });
  if (!place || markOf(place) !== mark) {
    const message = 'This cursor no longer points into the list';
    throw new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: 'query.cursor', message },
    ]);
  }
  return place;
}
