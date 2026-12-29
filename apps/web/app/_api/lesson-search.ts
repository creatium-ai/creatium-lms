import 'server-only';
import { FoundLessons, LessonSearchQuery } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiFailure, type ApiResult } from './call';

const NOT_VALID: ApiFailure = { code: 'validation_failed', status: 400, requestId: null };

/** Lessons of the signed-in person's courses with these words in them, best first. */
export async function searchMyLessons(
  asked: URLSearchParams,
  context?: ApiCallContext,
): Promise<ApiResult<FoundLessons>> {
  const query = LessonSearchQuery.safeParse({
    q: asked.get('q'),
    cursor: asked.get('cursor') ?? undefined,
  });
  if (!query.success) {
    return { ok: false, failure: NOT_VALID };
  }
  const { q, cursor, limit } = query.data;
  return callApi(
    {
      method: 'GET',
      path: '/me/lesson-search',
      query: { q, cursor, limit: String(limit) },
      shape: FoundLessons,
    },
    context,
  );
}
