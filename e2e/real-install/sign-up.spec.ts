import { expect, test, type Browser, type Page } from '@playwright/test';
import { InvitePage } from '../pages/invite-page';
import { inviteByMail, signUpWithEmail } from './parts/join';
import { authenticatorCount } from './parts/keycloak';
import { inbox } from './parts/mail';
import * as P from './parts/people';
import { addPerson, giveRoleOnRolesPage } from './parts/roles';

const EMAIL = 'iris.wood@example.test';
const COMPANY = 'Willow Works';
const ACCOUNT_MANAGER = { email: 'otto.patel@example.test', first: 'Otto', last: 'Patel' };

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
// Playwright also writes the page as text (error-context.md), which real-install.yml leaves out.
test.use({ baseURL: 'http://localhost:3000', trace: 'off', screenshot: 'off', video: 'off' });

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
  await P.enterCode(page, await P.setUpCode(page));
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
    await P.enterCode(admin, await P.setUpCode(admin));
    await expect(admin).toHaveURL(/\/admin/);
    await admin.context().close();
  });

  await test.step('a manager turns their own authenticator on and off', async () => {
    await addPerson(page, ACCOUNT_MANAGER);
    await giveRoleOnRolesPage(page, ACCOUNT_MANAGER);
    const context = await browser.newContext({ baseURL: 'http://localhost:3000' });
    try {
      await checkOwnAuthenticator(await context.newPage(), page);
    } finally {
      await context.close();
    }
  });
});

async function checkOwnAuthenticator(page: Page, admin: Page): Promise<void> {
  const path = '/admin/settings/account';
  const main = page.getByRole('main');
  const turnOn = main.getByRole('button', { name: 'Turn on', exact: true });
  const turnOff = main.getByRole('button', { name: 'Turn off', exact: true });
  const code = page.locator('input[name=otp]');

  await P.signIn(page, ACCOUNT_MANAGER, path);
  await expect(page).toHaveURL(path);
  await expect(turnOn).toBeVisible();
  expect(await authenticatorCount(ACCOUNT_MANAGER)).toBe(0);

  await turnOn.click();
  const secret = await P.setUpOwnCode(page, ACCOUNT_MANAGER);
  await expect(code.or(turnOff)).toBeVisible();
  if (await code.isVisible()) {
    await P.enterCode(page, secret);
  }
  await expect(page).toHaveURL(path);
  await expect(turnOff).toBeVisible();
  expect(await authenticatorCount(ACCOUNT_MANAGER)).toBe(1);

  // A new browser sign-in proves the enrolled code and makes this account change fresh.
  await page.context().clearCookies();
  await P.signIn(page, ACCOUNT_MANAGER, path);
  await expect(code).toBeVisible();
  await P.enterCode(page, secret);
  await expect(page).toHaveURL(path);

  await turnOff.click();
  const confirm = page.getByRole('alertdialog', { name: 'Turn off two-step sign-in?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(turnOff).toBeFocused();
  expect(await authenticatorCount(ACCOUNT_MANAGER)).toBe(1);
  await turnOff.click();
  await confirm.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Two-step sign-in is off.')).toBeVisible();
  expect(await authenticatorCount(ACCOUNT_MANAGER)).toBe(0);

  await page.context().clearCookies();
  await P.signIn(page, ACCOUNT_MANAGER, path);
  await expect(page).toHaveURL(path);
  await expect(turnOn).toBeVisible();
  await expect(code).toHaveCount(0);

  await admin.goto('/admin/settings/audit-log');
  const records = admin.getByRole('region', { name: 'Audit records' }).getByRole('listitem');
  for (const change of ['on', 'off']) {
    await expect(
      records.filter({
        hasText: `${P.nameOf(ACCOUNT_MANAGER)} turned ${change} two-step sign-in for their own account`,
      }),
    ).toHaveCount(1);
  }
}
