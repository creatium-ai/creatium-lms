import 'server-only';
import { PollReport, type ItemParams } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import type { ApiResult as AnswerOf } from './call';
import { callApiFile } from './call-file';

const pathOf = ({ courseId, itemId }: ItemParams): string =>
  `/progress/courses/${encodeURIComponent(courseId)}/polls/${encodeURIComponent(itemId)}`;

/** What came of a poll of a course. */
export const fetchPollReport = (
  poll: ItemParams,
  session?: ApiSession,
): Promise<ApiResult<PollReport>> =>
  callAdminApi({ path: pathOf(poll), shape: PollReport }, session);

/** The same as a CSV file. */
export const fetchPollCsv = (poll: ItemParams): Promise<AnswerOf<ArrayBuffer>> =>
  callApiFile({ method: 'GET', path: `${pathOf(poll)}/export` });
