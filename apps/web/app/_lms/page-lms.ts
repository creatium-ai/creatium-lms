import { COMPANY_HEADERS } from '@open-lms/contracts';
import { noticeAnswer } from '../_update/watch';

/** The LMS this browser tab was opened for. It never changes while the document is there. */
let current: string | null = null;
let patched = false;

export const pageLms = (): string | null => current;

/** For a request that `fetch` does not make. */
export const pageLmsHeaders = (): Record<string, string> =>
  current === null ? {} : { [COMPANY_HEADERS.page]: current };

const addressOf = (input: RequestInfo | URL): string =>
  input instanceof Request ? input.url : String(input);

const isOwn = (input: RequestInfo | URL): boolean =>
  URL.canParse(addressOf(input), window.location.href) &&
  new URL(addressOf(input), window.location.href).origin === window.location.origin;

/** The headers of a call to our own site, with the LMS of this page once it is known. */
function withLms(input: RequestInfo | URL, init?: RequestInit): RequestInit | undefined {
  if (current === null) {
    return init;
  }
  const given = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  const headers = new Headers(given);
  headers.set(COMPANY_HEADERS.page, current);
  return { ...init, headers };
}

/**
 * The one place that every call of this tab to its own site goes through: the pages Next.js reads,
 * server actions and our own routes alike. No single caller can then forget to say which LMS the
 * page is of, or to look whether the answer says that the page is from before an update.
 */
export function watchOwnCalls(): void {
  if (patched) {
    return;
  }
  patched = true;
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) =>
    isOwn(input) ? noticeAnswer(await send(input, withLms(input, init))) : send(input, init);
}

/** Every call from now on says that this tab is of this LMS. */
export function bindPageTo(id: string): void {
  current = id;
  watchOwnCalls();
}
