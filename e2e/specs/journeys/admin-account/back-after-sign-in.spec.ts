import { ACCESS_TOKEN_COOKIE, expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

// What the browser's Back asks for after a sign-in: the return address, whose attempt is used up.
const BACK = '/auth/callback?code=used&state=over';

for (const [who, home] of [
  ['learner', '/learner'],
  ['unit-manager', '/admin'],
] as const) {
  test(`Back after signing in leads a ${who} to their own home`, async ({ page, signInAs }) => {
    await signInAs(who);
    await page.goto(BACK);
    await expect(page).toHaveURL((url) => url.pathname === home);
    await expect(page.getByRole('main')).toBeVisible();
  });
}

test('with a sign-in that has ended, Back comes to rest on the sign-in page', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: ACCESS_TOKEN_COOKIE, value: 'ended', url: baseURL }]);
  await page.goto(BACK);
  await expect(page.getByRole('region', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/admin');
});

test('without one, the page says that sign-in did not finish', async ({ page }) => {
  await page.goto(BACK);
  await expect(page).toHaveURL(/\/auth\/problem\?reason=failed$/);
});
