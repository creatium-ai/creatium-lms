import { LearningLogPage, LearningLogQuery } from '@open-lms/contracts';
import { listLearningEvents, type Database } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../audit-log/cursor.js';
import { ApiError } from '../errors.js';
import { overUnits, type Api } from '../http/route.js';

const TOO_LONG =
  'This search takes too long. Narrow it down by person, by course or by a shorter time.';

/** What people did in their courses, for whoever may see their progress. */
export function registerLearningLog(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/learning-events',
    access: overUnits('progress.read'),
    query: LearningLogQuery,
    response: LearningLogPage,
    cacheControl: 'no-store',
    handler: async ({ scope, query }) => {
      const { personId: userId, cursor, ...filter } = query;
      const after = cursor === undefined ? undefined : decodeCursor(cursor);
      const outcome = await listLearningEvents(db(), { ...filter, scope, userId, after });
      if ('refused' in outcome) {
        throw new ApiError('query_too_broad', TOO_LONG);
      }
      const { events, next } = outcome.page;
      return { items: events, nextCursor: next ? encodeCursor(next) : null };
    },
  });
}
