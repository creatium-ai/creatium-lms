import { FoundLessons } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Lessons of my courses with these words in them. The cursor asks for the ones after. */
export function findLessons(
  words: string,
  cursor: string | null = null,
): Promise<ClientResult<FoundLessons>> {
  const query = new URLSearchParams({ q: words, ...(cursor === null ? {} : { cursor }) });
  return callLearnerApi({
    method: 'GET',
    path: `/me/lesson-search?${query.toString()}`,
    shape: FoundLessons,
  });
}
