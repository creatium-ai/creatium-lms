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

// The sign-up code, the pass and the authenticator setup must stay out of CI artifacts.
test.use({ baseURL: 'http://localhost:3000', trace: 'off', screenshot: 'off' });

test('one email opens the new company’s admin area after the required authenticator step', async ({
  page,
}) => {
  await page.goto('/start');
  await page.getByLabel('Company name').fill(COMPANY);
  await expect(page.getByLabel('Company address')).toHaveValue('willow-works');
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByLabel('Password').fill(process.env.PERSON_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').fill(await signUpCode());
  await page.getByRole('button', { name: 'Create company' }).click();

  // A password or email challenge here would be a second sign-in. Only OTP setup is expected.
  const signIn = page.locator('#kc-form-login, #lms-email-code, #lms-code-form');
  await expect(page.locator('input[name=totp]').or(signIn)).toBeVisible();
  await expect(signIn).toHaveCount(0);
  const secret = await setUpCode(page);
  await enterCode(page, secret);
  await expect(page).toHaveURL('/admin');
  await expect(page.getByRole('heading', { level: 1, name: /^Good \w+, Iris$/ })).toBeVisible();
  await page.goto('/admin/setup?step=name');
  await expect(page.getByLabel('Organisation name')).toHaveValue(COMPANY);
  expect(await inbox()).toHaveLength(1);
});
