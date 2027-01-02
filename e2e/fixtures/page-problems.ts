import type { Page, Request } from '@playwright/test';
import { handOvers } from './hand-over.ts';
import { leftBehind } from './left-behind.ts';

const expectedAborts = new WeakSet<Request>();

/** Only the exact requests a journey cancels on purpose. */
export function expectAbort(request: Request): void {
  expectedAborts.add(request);
}

const FIRST_ERROR_STATUS = 400;

const aborted = (url: string): string => `request failed: ${url} (net::ERR_ABORTED)`;

/** Chromium can drop the pending tab icon when the test leaves the page. */
const isTabIcon = (request: Request): boolean =>
  request.method() === 'GET' &&
  request.resourceType() === 'other' &&
  /^https?:\/\/[^/]+\/maker-icon\.svg$/.test(request.url());

/**
 * After a publish the menu and the tab load the new logo and icon, or our own mark in place of a wide
 * logo, and a test that goes on at once leaves the page meanwhile. One that is missing or refused
 * still has a status, and is reported.
 */
const isMark = (request: Request): boolean =>
  request.method() === 'GET' &&
  /^https?:\/\/[^/]+\/(learner-api\/me\/(logo|icon)\?v=|_next\/static\/media\/logo-mark\.[\w-]+\.svg$)/.test(
    request.url(),
  );

/** The bell asks how many are new on every page, and a test that goes on at once leaves meanwhile. */
const isBellCount = (request: Request): boolean =>
  request.method() === 'GET' &&
  /^https?:\/\/[^/]+\/learner-api\/me\/notifications\/unopened$/.test(request.url());

/**
 * A finished course asks for its certificate and its badges. A test that goes on at once leaves
 * meanwhile, and a look with a page of its own for phones asks again once it knows the width.
 */
const isAward = (request: Request): boolean =>
  request.method() === 'GET' &&
  /^https?:\/\/[^/]+\/learner-api\/me\/courses\/[^/]+\/(certificate|badges)(\?|$)/.test(
    request.url(),
  );

/** A company's sign-in page fetches its look ahead, for the next page, and may be left meanwhile. */
const isLookAhead = (request: Request): boolean =>
  request.method() === 'GET' &&
  /^https?:\/\/[^/]+\/learner-api\/companies\/[^/]+\/look$/.test(request.url());

/** The browser's own pages, such as the fonts of its PDF viewer, are not files of the app. */
const isBrowserOwn = (request: Request): boolean => request.url().startsWith('chrome://');

const isHarmless = (request: Request): boolean =>
  [isTabIcon, isMark, isBellCount, isAward, isLookAhead, isBrowserOwn].some((is) => is(request));

/** Records every console error, uncaught exception and failed request the page produces. */
export function collectPageProblems(page: Page): string[] {
  const problems: string[] = [];
  const downloads = new Set<string>();
  const forget = (problem: string): void => {
    const at = problems.lastIndexOf(problem);
    if (at >= 0) {
      problems.splice(at, 1);
    }
  };
  const signUp = handOvers((request) => forget(aborted(request.url())));
  const old = leftBehind(page);
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(`console error: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  // The browser gives up the page load that turns into a download, before or after it says so.
  page.on('download', (file) => {
    downloads.add(file.url());
    forget(aborted(file.url()));
  });
  page.on('requestfailed', (request) => {
    const problem = `request failed: ${request.url()} (${request.failure()?.errorText})`;
    const mayAbort = () =>
      expectedAborts.has(request) ||
      downloads.has(request.url()) ||
      isHarmless(request) ||
      old.mayAbort(request) ||
      signUp.mayAbort(request);
    if (problem !== aborted(request.url()) || !mayAbort()) {
      problems.push(problem);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= FIRST_ERROR_STATUS) {
      problems.push(`HTTP ${response.status()}: ${response.url()}`);
    } else {
      old.answered(response.request());
      signUp.answered(response.request());
    }
  });
  return problems;
}
