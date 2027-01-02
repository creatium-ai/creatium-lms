import 'server-only';
import { LearningLogPage } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

/** One page of what people did in their courses, newest first. `query` is the API's own. */
export const fetchLearningLog = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<LearningLogPage>> =>
  callAdminApi({ path: `/learning-events?${query}`, shape: LearningLogPage }, session);
