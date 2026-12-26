import 'server-only';
import type { ApiResult } from '../../_api/call';

const BAD_GATEWAY = 502;
const FIRST_FAILURE_STATUS = 400;

/** No file, and only the status says why. */
export const noFile = (status: number): Response =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** A CSV file as the API sent it, to be saved; a failure is its status and no more. */
export function csvAnswer(answer: ApiResult<ArrayBuffer>, fileName: string): Response {
  if (!answer.ok) {
    const { status } = answer.failure;
    return noFile(status >= FIRST_FAILURE_STATUS ? status : BAD_GATEWAY);
  }
  return new Response(answer.data, {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
