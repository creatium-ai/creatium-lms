import 'server-only';
import { ItemParams } from '@open-lms/contracts';
import { fetchPollCsv } from '../../../../../../../_api/poll-report';
import type { Me } from '../../../../../../../_api/me';
import type { RouteParams } from '../../../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../../../_guard/csv-answer';

const FORBIDDEN = 403;
const NOT_FOUND = 404;

export const exportRefused = (): Response => noFile(FORBIDDEN);

/** What came of a poll, as a file; a failure is its status and no more. */
export async function exportPoll(
  _query: URLSearchParams,
  _me: Me,
  params: RouteParams,
): Promise<Response> {
  const { id, itemId } = await params;
  const poll = ItemParams.safeParse({ courseId: id, itemId });
  return poll.success ? csvAnswer(await fetchPollCsv(poll.data), 'poll.csv') : noFile(NOT_FOUND);
}
