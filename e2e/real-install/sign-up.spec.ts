import { expect, test, type Browser, type Page } from '@playwright/test';
import { InvitePage } from '../pages/invite-page';
import { enterCode, setUpCode } from './parts/people';

const MAIL = 'http://127.0.0.1:8025/api/v1';
const EMAIL = 'iris.wood@example.test';
const COMPANY = 'Willow Works';

interface Mail {
  ID: string;
  To: { Address: string }[];
}

async function inbox(email = EMAIL) {
  const response = await fetch(`${MAIL}/messages`);
  const { messages } = (await response.json()) as { messages: Mail[] };
  return messages.filter((mail) => mail.To.some((to) => to.Address === email)).map((m) => m.ID);
}

async function inOnlyMail(email: string, wanted: RegExp): Promise<string> {
  await expect.poll(async () => (await inbox(email)).length).toBe(1);
  const [id] = await inbox(email);
  const response = await fetch(`${MAIL}/message/${id}`);
  const { Text } = (await response.json()) as { Text: string };
  const found = wanted.exec(Text)?.[0];
  if (!found) {
    throw new Error('The email did not hold what it is sent for.');
  }
  return found;
}

const SIGN_IN = '#kc-form-login, #lms-email-code, #lms-code-form, input[name=firstName]';

async function invite(page: Page, email: string, role?: string): Promise<string> {
  const people = new InvitePage(page);
  await page.goto('/admin/people');
  await people.openButton.click();
  await people.emails.fill(email);
  if (role) {
    await people.role.click();
    await people.option(role).click();
  }
  await people.send.click();
  await expect(people.summary).toBeVisible();
  return inOnlyMail(email, /http:\/\/localhost:3000\/willow-works\/invite\/[\w-]+/);
}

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
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill(COMPANY);
  await expect(page.getByText('localhost:3000/willow-works', { exact: true })).toBeVisible();
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByRole('button', { name: 'Continue' }).click();
  // The sixth digit sends the code by itself.
  await page.getByLabel('Code', { exact: true }).fill(await inOnlyMail(EMAIL, /\b\d{6}\b/));
  await page.getByLabel('New password').fill(process.env.PERSON_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Save password' }).click();

  // This install sets REQUIRE_ADMIN_MFA, so an authenticator is set up first. A password or an
  // email code asked for here would be a second sign-in.
  const signIn = page.locator('#kc-form-login, #lms-email-code, #lms-code-form');
  await expect(page.locator('input[name=totp]').or(signIn)).toBeVisible();
  await expect(signIn).toHaveCount(0);
  await enterCode(page, await setUpCode(page));
  await expect(page).toHaveURL('/admin/setup');
  await expect(page.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeVisible();
  await expect(page.getByText(COMPANY, { exact: true }).first()).toBeVisible();
  expect(await inbox()).toHaveLength(1);

  await test.step('an invited learner is in the LMS after one page', async () => {
    const link = await invite(page, 'noor.halim@example.test');
    const learner = await join(browser, link, 'Noor');
    await expect(learner).toHaveURL('/learner');
    await expect(learner.locator(SIGN_IN)).toHaveCount(0);
    await learner.context().close();
  });

  await test.step('an invited admin is asked for the authenticator, and nothing else', async () => {
    const link = await invite(page, 'tomas.reyes@example.test', 'Admin');
    const admin = await join(browser, link, 'Tomas Reyes');
    await expect(admin.locator('input[name=totp]').or(admin.locator(SIGN_IN))).toBeVisible();
    await expect(admin.locator(SIGN_IN)).toHaveCount(0);
    // As for the founder above: the first code sets the authenticator up, the next one signs in.
    await enterCode(admin, await setUpCode(admin));
    await expect(admin).toHaveURL(/\/admin/);
    await admin.context().close();
  });
});
