import type { Page, Request } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { GOOGLE_URL } from '../../../helpers/ports';
import { MOCK_API_PORT } from '../../../mock-api/personas';

const SETTINGS = '/settings';
const settingsRequest = (url: URL) => url.origin === GOOGLE_URL && url.pathname === SETTINGS;

test.skip(noMockApi, 'signs in through the mock API');
test.use({ baseURL: GOOGLE_URL });

/** Let one settings action reach the server and lose only its reply. */
async function loseDisconnectReply(page: Page): Promise<void> {
  let lost = false;
  await page.route(settingsRequest, async (route) => {
    const request = route.request();
    if (lost || request.method() !== 'POST' || !request.headers()['next-action']) {
      return route.fallback();
    }
    lost = true;
    const response = await route.fetch();
    expect(response.ok(), 'the disconnect action received an answer').toBe(true);
    await route.abort('connectionreset');
  });
}

const isSettingsRead = (request: Request): boolean =>
  request.method() === 'GET' &&
  settingsRequest(new URL(request.url())) &&
  !request.headers()['next-router-prefetch'];

test('Back does not show a stale Google link while settings reload after a lost disconnect reply', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([
    /^request failed: http:\/\/localhost:\d+\/settings \(net::ERR_CONNECTION_RESET\)$/,
    /^console error: (?:Failed to fetch|Failed to load resource: net::ERR_CONNECTION_RESET)$/,
  ]);
  const token = await signInAs('learner');
  await page.goto(SETTINGS);
  const disconnect = page.getByRole('button', { name: 'Disconnect Google' });
  await expect(disconnect).toBeVisible();
  await loseDisconnectReply(page);
  await disconnect.click();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByText(/could not confirm whether Google was disconnected/i)).toBeVisible();

  const saved = await request.get(`http://localhost:${MOCK_API_PORT}/me/sign-in`, {
    headers: { authorization: `Bearer ${token}` },
  });
  await expect(saved).toBeOK();
  expect(await saved.json()).not.toHaveProperty('google');

  await page.locator('a[href="/courses"]:visible').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'My courses' })).toBeVisible();
  let letRead: () => void = () => undefined;
  const mayRead = new Promise<void>((resolve) => (letRead = resolve));
  let held: Request | undefined;
  await page.route(settingsRequest, async (route) => {
    const request = route.request();
    if (held || !isSettingsRead(request)) {
      return route.fallback();
    }
    held = request;
    await mayRead;
    await route.continue();
  });
  try {
    const reading = page.waitForRequest(isSettingsRead);
    await page.evaluate(() => window.history.back());
    const read = await reading;
    await expect.poll(() => held === read, { message: 'the Back read is held' }).toBe(true);
    await expect(page).toHaveURL((url) => url.pathname === SETTINGS);
    await expect(disconnect).toHaveCount(0);
    const returning = page.waitForResponse((response) => response.request() === read);
    letRead();
    expect((await returning).ok(), 'the held settings read succeeded').toBe(true);
  } finally {
    letRead();
  }

  await expect(page.getByRole('button', { name: 'Edit your name' })).toBeVisible();
  await expect(disconnect).toHaveCount(0);
});
