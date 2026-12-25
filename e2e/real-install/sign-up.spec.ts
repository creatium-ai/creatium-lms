import { expect, test, type Browser, type Page } from '@playwright/test';
import { InvitePage } from '../pages/invite-page';
import { inviteByMail, signUpWithEmail } from './parts/join';
import { inbox } from './parts/mail';
import { enterCode, setUpCode } from './parts/people';

const EMAIL = 'iris.wood@example.test';
const COMPANY = 'Willow Works';

const SIGN_IN = '#kc-form-login, #lms-email-code, #lms-code-form, input[name=firstName]';

/**
 * Opens the link in a browser of their own and gives a name and a password. This
 * install emails no sign-in codes, so it asks for one.
 */
async function join(browser: Browser, link: string, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const invited = new InvitePage(page);
  await page.goto(link);
  await expect(invited.heading).toHaveText(`Join ${COMPANY}`);
  await invited.name.fill(name);
  await invited.password.fill(process.env.PERSON_PASSWORD ?? '');
  await invited.joinButton.click();
  return page;
}

// The sign-up code, the proof, the pass and the authenticator setup must stay out of CI artifacts.
test.use({ baseURL: 'http://localhost:3000', trace: 'off', screenshot: 'off' });

test('one email opens the new company’s setup, after the authenticator this install requires', async ({
  page,
  browser,
}) => {
  test.slow();
  await signUpWithEmail(page, COMPANY, EMAIL);

  // This install sets REQUIRE_ADMIN_MFA, so an authenticator is set up first. A password or an
  // email code asked for here would be a second sign-in.
  const signIn = page.locator('#kc-form-login, #lms-email-code, #lms-code-form');
  await expect(page.locator('input[name=totp]').or(signIn)).toBeVisible();
  await expect(signIn).toHaveCount(0);
  await enterCode(page, await setUpCode(page));
  await expect(page).toHaveURL('/admin/setup');
  await expect(page.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeVisible();
  await expect(page.getByText(COMPANY, { exact: true }).first()).toBeVisible();
  expect(await inbox(EMAIL)).toHaveLength(1);

  await test.step('an invited learner is in the LMS after one page', async () => {
    const link = await inviteByMail(page, 'noor.halim@example.test');
    const learner = await join(browser, link, 'Noor');
    await expect(learner).toHaveURL('/learner');
    await expect(learner.locator(SIGN_IN)).toHaveCount(0);
    await learner.context().close();
  });

  await test.step('an invited admin is asked for the authenticator, and nothing else', async () => {
    const link = await inviteByMail(page, 'tomas.reyes@example.test', 'Admin');
    const admin = await join(browser, link, 'Tomas Reyes');
    await expect(admin.locator('input[name=totp]').or(admin.locator(SIGN_IN))).toBeVisible();
    await expect(admin.locator(SIGN_IN)).toHaveCount(0);
    // As for the founder above: the first code sets the authenticator up, the next one signs in.
    await enterCode(admin, await setUpCode(admin));
    await expect(admin).toHaveURL(/\/admin/);
    await admin.context().close();
  });
});
