import { CALENDAR_FILE_TYPE } from '@open-lms/contracts';
import { readCalendarFile, type CalendarAnswer } from '../../../_api/calendar-file';

// The address is a key, so nothing on the way may keep it or the file. That no
// page is told of it is in next.config, whose headers win over these.
const HEADERS = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const FILE_HEADERS = {
  'content-type': `${CALENDAR_FILE_TYPE}; charset=utf-8`,
  'content-disposition': 'attachment; filename="due-dates.ics"',
};
const QUARTER_HOUR = '900';

const answer = (status: number, headers = {}, body: string | null = null): Response =>
  new Response(body, { status, headers: { ...HEADERS, ...headers } });

const wait = (status: number, retryAfter: string | null = QUARTER_HOUR): Response =>
  answer(status, { 'retry-after': retryAfter ?? QUARTER_HOUR });

// Only a whole file is a success: an app that took anything else for one would empty the calendar.
function toResponse(read: CalendarAnswer): Response {
  switch (read.kind) {
    case 'file':
      return answer(200, FILE_HEADERS, read.text);
    case 'not_found':
      return answer(404);
    case 'too_many':
      return wait(429, read.retryAfter);
    case 'unavailable':
      return wait(503);
  }
}

/** What a calendar app reads, without a sign-in. Any site may ask, and no page may read it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  return toResponse(await readCalendarFile((await params).file, request.headers));
}
