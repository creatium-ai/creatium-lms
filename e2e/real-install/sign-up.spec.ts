import { expect, test } from '@playwright/test';
import { enterCode, setUpCode } from './parts/people';

const MAIL = 'http://127.0.0.1:8025/api/v1';
const EMAIL = 'iris.wood@example.test';
const COMPANY = 'Willow Works';

interface Mail {
  ID: string;
  To: { Address: string }[];
}

async function inbox() {
  const response = await fetch(`${MAIL}/messages`);
  const { messages } = (await response.json()) as { messages: Mail[] };
  return messages.filter((mail) => mail.To.some((to) => to.Address === EMAIL)).map((m) => m.ID);
}

async function signUpCode() {
  await expect.poll(async () => (await inbox()).length).toBe(1);
  const [id] = await inbox();
  const response = await fetch(`${MAIL}/message/${id}`);
  const { Text } = (await response.json()) as { Text: string };
  const code = /\b\d{6}\b/.exec(Text)?.[0];
  if (!code) {
    throw new Error('The sign-up email had no code.');
  }
  return code;
}

// The sign-up code, the proof, the pass and the authenticator setup must stay out of CI artifacts.
test.use({ baseURL: 'http://localhost:3000', trace: 'off', screenshot: 'off' });

test('one email opens the new company’s setup, after the authenticator this install requires', async ({
  page,
}) => {
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill(COMPANY);
  await expect(page.getByText('localhost:3000/willow-works', { exact: true })).toBeVisible();
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByRole('button', { name: 'Continue' }).click();
  // The sixth digit sends the code by itself.
  await page.getByLabel('Code', { exact: true }).fill(await signUpCode());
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
});
