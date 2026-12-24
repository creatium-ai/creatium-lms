import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'uses a code and a taken address from the mock API');

test('start free, confirm by email and go on to admin sign-in', async ({ page }) => {
  const email = 'lea@example.org';
  const typed = ['Forest', 'Mill', '72'].join(' ');
  const early: string[] = [];
  let codeRequests = 0;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/start' && request.postData()?.includes(email)) {
      codeRequests++;
    }
    if (request.postData()?.includes(typed)) {
      early.push(path);
    }
  });
  await page.goto('/start');
  await page.getByLabel('Company name').fill('River Mill');
  await expect(page.getByLabel('Company address')).toHaveValue('river-mill-2');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password').fill(typed);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Send code' }).click();
  const code = page.getByLabel('6-digit code');
  await expect(code).toBeFocused();
  await code.fill('472601');
  await page.getByRole('button', { name: 'Send a new code' }).click();
  await expect(code).toHaveValue('');
  expect(codeRequests).toBe(2);
  await expect(code).toBeFocused();
  await expectNoHorizontalOverflow(page);
  expect(early).toEqual([]);
  await code.fill('015237');
  const signIn = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/auth/sign-in',
  );
  await page.getByRole('button', { name: 'Create company' }).click();
  const sent = await signIn;
  expect(sent.method()).toBe('POST');
  expect(Object.fromEntries(new URLSearchParams(sent.postData() ?? ''))).toEqual({
    email,
    returnTo: '/admin',
  });
  await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth(\?|$)/);
});
