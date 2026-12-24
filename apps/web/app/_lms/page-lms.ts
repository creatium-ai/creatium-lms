import { COMPANY_HEADERS } from '@open-lms/contracts';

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

/**
 * Every call this tab makes to its own site says which LMS the page is of: the pages Next.js reads,
 * server actions and our own routes alike. No single caller can then forget to.
 */
export function bindPageTo(id: string): void {
  current = id;
  if (patched) {
    return;
  }
  patched = true;
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (current === null || !isOwn(input)) {
      return send(input, init);
    }
    const given = init?.headers ?? (input instanceof Request ? input.headers : undefined);
    const headers = new Headers(given);
    headers.set(COMPANY_HEADERS.page, current);
    return send(input, { ...init, headers });
  };
}
