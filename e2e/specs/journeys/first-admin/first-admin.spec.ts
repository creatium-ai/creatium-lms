import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/first-admin';
import { expectAbort } from '../../../fixtures/page-problems';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { ADMIN_SIGN_IN, ADMIN_SIGN_UP } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'needs an install of its own');

const TITLE = 'Create your admin account';
const EMAIL = 'fern.alder@example.test';
const WORDS = ['river', 'meadow'].join('-');
const GOOD = [WORDS, '42'].join('-');

async function tabTo(page: Page, control: Locator): Promise<void> {
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
}

async function open(page: Page, web: string) {
  await page.goto(`${web}/admin`);
  const form = page.getByRole('form', { name: TITLE });
  await expect(form.getByRole('heading', { name: TITLE })).toBeVisible();
  await expectSound(page);
  const first = form.getByLabel('First name');
  const last = form.getByLabel('Last name');
  const email = form.getByLabel('Work email');
  const password = form.getByLabel('Password', { exact: true });
  const create = form.getByRole('button', { name: 'Create account' });
  await tabTo(page, first);
  return { form, first, last, email, password, create };
}

async function mistake(field: Locator, message: string): Promise<void> {
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(message);
}

async function replaceText(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

async function enterDetails(
  page: Page,
  fields: Awaited<ReturnType<typeof open>>,
  password: string,
) {
  await expect(fields.first).toBeFocused();
  await page.keyboard.type('Fern');
  await tabTo(page, fields.last);
  await page.keyboard.type('Alder');
  await tabTo(page, fields.email);
  await replaceText(page, EMAIL);
  await tabTo(page, fields.password);
  await replaceText(page, password);
  await tabTo(page, fields.form.getByRole('button', { name: 'Show password' }));
  await tabTo(page, fields.create);
}

test('the first visitor corrects the form and goes on to sign in by keyboard', async ({
  page,
  install,
}) => {
  test.slow();
  const fields = await open(page, install.web);
  const { first, last, email, password } = fields;
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') {
      posts.push(request.url());
    }
  });

  await test.step('each mistake is named before anything is sent', async () => {
    await tabTo(page, last);
    await tabTo(page, email);
    await page.keyboard.type('fern');
    await tabTo(page, password);
    await page.keyboard.type('short');
    await page.keyboard.press('Enter');
    await expect(first).toBeFocused();
    await mistake(first, 'Enter your first name.');
    await mistake(last, 'Enter your last name.');
    await mistake(email, 'Enter a full email address.');
    await mistake(password, 'Use 8 to 128 characters.');
    await expectSound(page);
    expect(posts).toEqual([]);
  });

  await test.step('the sign-in server refuses the password and the other answers stay', async () => {
    await enterDetails(page, fields, WORDS);
    await page.keyboard.press('Enter');
    await expect(fields.form.getByText('Use at least one number.')).toBeVisible();
    await expect(password).toHaveAccessibleDescription(/Use at least one number\./);
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(first).toHaveValue('Fern');
    await expect(last).toHaveValue('Alder');
    await expect(email).toHaveValue(EMAIL);
    await expect(password).toHaveValue(WORDS);
    await expectSound(page);
    await expect(password).toBeFocused();
  });

  await test.step('the corrected password leads straight to sign-in, with setup next', async () => {
    await replaceText(page, GOOD);
    // Chromium can report the successful action as aborted when the sign-in form navigates away.
    // Only this response may be interrupted. The sign-in request and destination are checked below.
    const created = page
      .waitForResponse((response) => {
        const request = response.request();
        return (
          response.url() === `${install.web}/admin` &&
          request.method() === 'POST' &&
          request.resourceType() === 'fetch' &&
          response.status() === 200
        );
      })
      .then((response) => expectAbort(response.request()));
    const signingIn = page.waitForRequest(`${install.web}/auth/sign-in`);
    await page.keyboard.press('Enter');
    const [sent] = await Promise.all([signingIn, created]);
    expect(sent.method()).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(sent.postData() ?? ''))).toEqual({
      email: EMAIL,
      returnTo: '/admin/setup',
    });
    await page.waitForURL(/\/protocol\/openid-connect\/auth$/);
  });

  await test.step('neither admin entry page offers to create another account', async () => {
    await page.goto(`${install.web}/admin`);
    await expect(page.getByRole('heading', { name: ADMIN_SIGN_IN })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Work email' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(fields.form).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create account' })).toHaveCount(0);
    await expectSound(page);
    await page.goto(`${install.web}/admin/sign-up`);
    await expect(page.getByRole('heading', { name: ADMIN_SIGN_UP })).toBeVisible();
    await expect(fields.form).toHaveCount(0);
  });
});

test('a form left open cannot create a second admin', async ({ page, request, install }) => {
  const fields = await open(page, install.web);
  await enterDetails(page, fields, GOOD);
  const other = await request.post(`${install.api}/first-admin`, {
    data: { firstName: 'Kit', lastName: 'Aspen', email: 'kit@example.test', password: GOOD },
  });
  await expect(other).toBeOK();

  await page.keyboard.press('Enter');
  const late = page.getByRole('heading', { name: 'This LMS already has an admin' });
  await expect(late).toBeFocused();
  await expect(fields.form).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expectSound(page);
  await expect(page).toHaveURL(`${install.web}/admin`);
});
