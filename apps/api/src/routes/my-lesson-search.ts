import { z } from 'zod';
import { FoundLessons, LessonSearchQuery } from '@open-lms/contracts';
import { searchMyLessons, type Database } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { type Api } from '../http/route.js';

/** More lessons than anyone looks through. It keeps a made-up cursor within what Postgres counts. */
const FARTHEST = 100_000;
const Place = z.strictObject({ skip: z.int().min(1).max(FARTHEST) });

export function registerMyLessonSearch(api: Api, db: () => Database): void {
  /** Looks for words in the lessons of the courses I can open, and in no others. It only reads. */
  api.route({
    method: 'get',
    path: '/me/lesson-search',
    access: 'signed-in',
    query: LessonSearchQuery,
    response: FoundLessons,
    handler: async ({ principal: { organisationId, id: userId }, query }) => {
      const { items, next } = await searchMyLessons(db(), {
        organisationId,
        userId,
        typed: query.q,
        skip: decodeCursor(Place, query.cursor)?.skip ?? 0,
        limit: query.limit,
      });
      return { items, nextCursor: encodeCursor(next) };
    },
  });
}
