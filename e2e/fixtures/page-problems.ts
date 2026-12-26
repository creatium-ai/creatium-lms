import { type Page, type Request } from '@playwright/test';

const FIRST_ERROR_STATUS = 400;

const aborted = (url: string): string => `request failed: ${url} (net::ERR_ABORTED)`;

/**
 * Two answers send the browser on to the sign-in at once: the page that answers an email, and the
 * check of the code in the sign-up. The browser can leave before it has noted the end of the answer,
 * and then calls the request aborted.
 */
const isHandOver = (request: Request): boolean => {
  const { pathname } = new URL(request.url());
  const path = request.isNavigationRequest() ? '/auth/sign-in' : '/sign-up';
  return request.method() === 'POST' && pathname === path;
};

/** Chromium can drop the pending tab icon when the test leaves the page. */
const isTabIcon = (request: Request): boolean =>
  request.method() === 'GET' &&
  request.resourceType() === 'other' &&
  /^https?:\/\/[^/]+\/maker-icon\.svg$/.test(request.url());

/** Records every console error, uncaught exception and failed request the page produces. */
export function collectPageProblems(page: Page): string[] {
  const problems: string[] = [];
  const downloads = new Set<string>();
  const handedOver = new Set<Request>();
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(`console error: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  // The browser gives up the page load that turns into a download, before or after it says so.
  page.on('download', (file) => {
    downloads.add(file.url());
    const at = problems.indexOf(aborted(file.url()));
    if (at >= 0) {
      problems.splice(at, 1);
    }
  });
  page.on('requestfailed', (request) => {
    const problem = `request failed: ${request.url()} (${request.failure()?.errorText})`;
    const expected = downloads.has(request.url()) || handedOver.has(request) || isTabIcon(request);
    if (!(expected && problem === aborted(request.url()))) {
      problems.push(problem);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= FIRST_ERROR_STATUS) {
      problems.push(`HTTP ${response.status()}: ${response.url()}`);
    } else if (isHandOver(response.request())) {
      handedOver.add(response.request());
    }
  });
  return problems;
}
