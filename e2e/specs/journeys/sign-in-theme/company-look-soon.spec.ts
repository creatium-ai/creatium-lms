import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { expectAbort } from '../../../fixtures/page-problems';
import { expect, test } from '../../../fixtures/test';
import { keycloakPage, readTheme } from '../../../helpers/keycloak-page';
import { noMockApi } from '../../../helpers/mock-api';
import { WEB_PORT } from '../../../helpers/ports';

const WEB = `http://localhost:${WEB_PORT}`;
const FIRST = '/realms/lms/protocol/openid-connect/auth?lms_company=north-school';
const NEXT = '/realms/lms/login-actions/authenticate';
const LOOK = '/learner-api/companies/north-school/look';
const PHOTO = '/learner-api/companies/north-school/sign-in';
/** Far longer than the test looks for the company, as on a slow line. */
const SCRIPT_TAKES_MS = 6000;

test.skip(noMockApi, 'reads the company of the mock API');

/** As Keycloak builds it: our script in the head, its own scripts after the page. */
const PAGE = keycloakPage(
  `<button class="pf-v5-c-button pf-m-primary">Next</button>
   <div id="lms-web" hidden data-url="${WEB}" data-name="Northwind"></div>`,
  `<script>${readTheme('resources/js/company-look.js')}</script>
   <script type="module" src="/slow.js"></script>`,
);

let auth: Server;
let authUrl: string;

test.beforeAll(async () => {
  auth = createServer((request, response) => {
    if (request.url === '/slow.js') {
      response.setHeader('content-type', 'text/javascript');
      setTimeout(() => response.end(), SCRIPT_TAKES_MS);
      return;
    }
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(PAGE);
  });
  await new Promise<void>((ready) => auth.listen(0, 'localhost', ready));
  authUrl = `http://localhost:${(auth.address() as AddressInfo).port}`;
});

// The test goes on without the slow script.
test.beforeEach(({ page }) => {
  page.on('request', (request) => {
    if (request.url().endsWith('/slow.js')) {
      expectAbort(request);
    }
  });
});

test.afterAll(() => {
  auth.closeAllConnections();
  auth.close();
});

/** Counts the answers at a path that came over the network, not from what the browser kept. */
async function countAnswers(page: Page, path: string): Promise<() => number> {
  const devtools = await page.context().newCDPSession(page);
  const kept = new Set<string>();
  const asked = new Set<string>();
  const whole = new Set<string>();
  devtools.on('Network.requestServedFromCache', ({ requestId }) => kept.add(requestId));
  devtools.on('Network.responseReceived', ({ requestId, response }) => {
    if (new URL(response.url).pathname === path && !response.fromDiskCache) {
      asked.add(requestId);
    }
  });
  devtools.on('Network.loadingFinished', ({ requestId }) => whole.add(requestId));
  await devtools.send('Network.enable');
  return () => [...asked].filter((id) => whole.has(id) && !kept.has(id)).length;
}

async function expectCompany(page: Page) {
  // Well before the slow script is there.
  await expect(page.locator('#kc-header-wrapper b')).toHaveText('North School', { timeout: 2500 });
  await expect(page.locator('html')).not.toHaveClass(/lms-company-waiting/);
}

/** Until the page has the company's photo, from wherever it came. */
const photoThere = (page: Page) =>
  page.waitForFunction(
    (path) => performance.getEntriesByType('resource').some(({ name }) => name.includes(path)),
    PHOTO,
  );

test('the steps after a company page show the company without waiting', async ({ page }) => {
  const looks = await countAnswers(page, LOOK);
  const photos = await countAnswers(page, PHOTO);
  await page.goto('/north-school');
  await expect(page.getByRole('main')).toContainText('North School');
  await expect.poll(looks).toBe(1);
  await expect.poll(photos).toBe(1);

  await page.goto(authUrl + FIRST, { waitUntil: 'commit' });
  await expectCompany(page);
  await photoThere(page);
  await page.goto(authUrl + NEXT, { waitUntil: 'commit' });
  await expectCompany(page);
  await photoThere(page);
  expect(looks(), 'both steps used what the browser had').toBe(1);
  expect(photos(), 'and its photo').toBe(1);
});

test('a sign-in step opened by itself does not wait for the slow scripts', async ({ page }) => {
  await page.goto(authUrl + FIRST, { waitUntil: 'commit' });
  await expectCompany(page);
});
