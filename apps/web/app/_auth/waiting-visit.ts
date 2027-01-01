import 'server-only';
import { cookieOptions, type CookieReader, type CookieWriter } from './token-cookies';

const NAME = 'lms_visit_waiting';
/** Long enough to read the question. Then the person opens the course again from their LMS. */
const SECONDS = 600;
const VALUE = /^([\da-f-]{36})\.([\w.~+/-]+=*)$/i;

/** Somebody the other LMS has sent, who is not let in to this browser yet. */
export interface WaitingVisit {
  courseId: string;
  token: string;
}

export const ltiPath = (sharedId: string, step: 'continue' | 'ask'): string =>
  `/auth/lti/${encodeURIComponent(sharedId)}/${step}`;

// Only for the addresses of this shared course, so two windows do not undo each other.
const options = (sharedId: string, seconds: number) =>
  cookieOptions(`/auth/lti/${encodeURIComponent(sharedId)}`, seconds);

export function keepWaiting(jar: CookieWriter, sharedId: string, visit: WaitingVisit): void {
  jar.set(NAME, `${visit.courseId}.${visit.token}`, options(sharedId, SECONDS));
}

export function waitingVisit(jar: CookieReader): WaitingVisit | null {
  const [, courseId, token] = VALUE.exec(jar.get(NAME)?.value ?? '') ?? [];
  return courseId && token ? { courseId, token } : null;
}

export function dropWaiting(jar: CookieWriter, sharedId: string): void {
  jar.set(NAME, '', options(sharedId, 0));
}
