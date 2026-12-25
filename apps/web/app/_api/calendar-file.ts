import 'server-only';
import { CALENDAR_FILE_TYPE } from '@open-lms/contracts';
import { apiBaseUrl } from '../_auth/session';
import { peerAddress } from './peer-address';

const TIMEOUT_MS = 30_000;
const FILE = /^([\w-]{1,200})\.ics$/;
/** Asked for in place of what cannot be a key, so that takes the same way to the same answer. */
const NO_KEY = 'none';

export type CalendarAnswer =
  | { kind: 'file'; text: string }
  | { kind: 'not_found' }
  | { kind: 'too_many'; retryAfter: string | null }
  | { kind: 'unavailable' };

async function read(response: Response): Promise<CalendarAnswer> {
  if (response.status === 404) {
    return { kind: 'not_found' };
  }
  if (response.status === 429) {
    return { kind: 'too_many', retryAfter: response.headers.get('retry-after') };
  }
  const isFile = response.headers.get('content-type')?.startsWith(CALENDAR_FILE_TYPE);
  return response.ok && isFile
    ? { kind: 'file', text: await response.text() }
    : { kind: 'unavailable' };
}

/**
 * The due dates behind a calendar link. The file's name holds the key, so neither it nor an error,
 * whose words can hold the address, is ever logged. The caller's cookies are not passed on.
 */
export async function readCalendarFile(name: string, asked: Headers): Promise<CalendarAnswer> {
  const base = apiBaseUrl();
  if (base === null) {
    return { kind: 'unavailable' };
  }
  try {
    const response = await fetch(`${base}/calendar/${FILE.exec(name)?.[1] ?? NO_KEY}`, {
      headers: { accept: CALENDAR_FILE_TYPE, ...peerAddress(asked) },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await read(response);
  } catch {
    return { kind: 'unavailable' };
  }
}
