import { z } from 'zod';
import { FoundLessons, LessonSearchQuery } from '@open-lms/contracts';
import { searchMyLessons, type Database } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { EnrolmentListKey } from './course-shapes.js';

/** What Postgres holds in an integer, for a made-up cursor. */
const Position = z.int().min(0).max(2_147_483_647);
/** Where the last lesson stands. It never has the words that were typed, nor a title. */
const Place = z.strictObject({
  tier: z.int().min(0).max(2),
  at: EnrolmentListKey.shape.at,
  courseId: z.guid(),
  scope: z.string().regex(/^[a-f0-9]{64}$/),
  revision: Position,
  module: Position,
  item: Position,
  itemId: z.guid().nullable(),
});
const HAS_MOVED = 'This cursor no longer points into the list';

export function registerMyLessonSearch(api: Api, db: () => Database): void {
  /** Looks for words in the lessons of the courses I can open, and in no others. It only reads. */
  api.route({
    method: 'get',
    path: '/me/lesson-search',
    access: 'signed-in',
    query: LessonSearchQuery,
    response: FoundLessons,
    handler: async ({ principal: { organisationId, id: userId }, query }) => {
      const page = await searchMyLessons(db(), {
        organisationId,
        userId,
        typed: query.q,
        after: decodeCursor(Place, query.cursor),
        limit: query.limit,
      });
      if (page === null) {
        throw new ApiError('validation_failed', 'Some of the input is not valid', [
          { path: 'query.cursor', message: HAS_MOVED },
        ]);
      }
      return { items: page.items, nextCursor: encodeCursor(page.next) };
    },
  });
}
