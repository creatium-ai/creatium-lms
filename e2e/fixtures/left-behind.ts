import type { Page, Request } from '@playwright/test';

/** The page asking the server for itself again, as after a save. It only reads. */
const isRefresh = (request: Request): boolean =>
  request.method() === 'GET' && request.headers()['rsc'] === '1';

/** A save through a server action. Its answer brings the page along, so it goes on after its start. */
const isAction = (request: Request): boolean =>
  request.method() === 'POST' && request.headers()['next-action'] !== undefined;

interface LeftBehind {
  /** Takes note of a request that was answered without an error. */
  answered: (request: Request) => void;
  /** Whether this request may be called aborted. */
  mayAbort: (request: Request) => boolean;
}

/**
 * A test sees that its save worked and loads a page at once. The browser then drops what is still
 * on its way for the old page. A save has to be answered first: one that was not may be lost. A
 * request that ends without a later page load was stopped by something else, and is told.
 */
export function leftBehind(page: Page): LeftBehind {
  const answers = new WeakSet<Request>();
  const left = new WeakSet<Request>();
  let asked: Request[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      asked.forEach((earlier) => left.add(earlier));
      asked = [];
    } else if (isRefresh(request) || isAction(request)) {
      asked.push(request);
    }
  });
  return {
    answered: (request) => void answers.add(request),
    mayAbort: (request) => left.has(request) && (isRefresh(request) || answers.has(request)),
  };
}
