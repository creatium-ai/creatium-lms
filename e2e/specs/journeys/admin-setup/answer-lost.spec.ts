import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { LAST_PASSWORD } from '../../../mock-api/my-sign-in';

test.skip(noMockApi, 'signs in through the mock API');

// The setup pages ignore a second press within 0.4 seconds, as a double tap.
const READ_MS = 500;
const UNSURE = 'No answer came, so this may or may not be saved. It is safe to try again.';
// Made up, and only for the mock API.
const KEY = 'test-key-0001';
const PASSWORD = 'only for the mock';

const main = (page: Page): Locator => page.getByRole('main');
const button = (page: Page, name: string): Locator =>
  main(page).getByRole('button', { name, exact: true });

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}

async function press(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name, exact: true }).click();
}

async function roomBetween(above: Locator, below: Locator): Promise<number> {
  const [first, second] = await Promise.all([above.boundingBox(), below.boundingBox()]);
  return first && second ? second.y - first.y - first.height : 0;
}

async function expectUnsure(page: Page, words = UNSURE): Promise<void> {
  const said = page.getByRole('alert').getByText(words);
  await atEverySize(page, () => expect(said).toBeVisible());
}

test('the company name can be saved again, and nobody else is blamed for it', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs('it-admin');
  await open(page, '/admin/settings/general');
  const answersCome = await loseAnswers(page, '/admin/settings/general');
  await page.getByLabel('Company name').fill('North School');
  await button(page, 'Save').click();
  await expectUnsure(page);

  await answersCome();
  await button(page, 'Save').click();
  await expect(main(page).getByText('Saved.', { exact: true })).toBeVisible();
  await expect(button(page, 'Save')).toBeDisabled();
});

test('setup goes on after a name and an end whose answers were lost', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  const heading = page.getByRole('heading', { level: 1 });
  let answersCome = await loseAnswers(page, '/admin/setup**');
  await page.getByLabel('Company name').fill('North School');
  await press(page, 'Continue');
  await expectUnsure(page);
  await answersCome();
  await press(page, 'Continue');
  await expect(heading).toHaveText('Start with a course');

  await press(page, 'Skip');
  await expect(heading).toHaveText('Invite your team');
  answersCome = await loseAnswers(page, '/admin/setup**');
  await press(page, 'Skip');
  await expectUnsure(page);
  await answersCome();
  await press(page, 'Skip');
  await expect(heading).toHaveText('Your LMS is ready');
});

test('a new password and two-step sign-in each say what may have happened', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs('admin');
  await open(page, '/admin/settings/account');
  const answersCome = await loseAnswers(page, '/admin/settings/account');
  await button(page, 'Change password').click();
  const field = page.getByLabel('New password', { exact: true });
  await field.fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password', exact: true }).click();
  await expectUnsure(page, 'your new password may already be the one that works.');
  const hint = page.getByText('Use at least 8 characters.', { exact: true });
  expect(await roomBetween(hint, page.getByRole('dialog').getByRole('alert'))).toBeGreaterThan(11);
  await answersCome();
  await page.getByRole('button', { name: 'Save password', exact: true }).click();
  await expect(field).toBeHidden();
  await expect(main(page).getByText('Your password is saved.')).toBeVisible();

  await loseAnswers(page, '/admin/settings/account');
  await button(page, 'Turn off').click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expectUnsure(page, 'two-step sign-in may already be off. Reload the page to see.');
  await page.reload();
  await expect(button(page, 'Turn off')).toBeHidden();
});

test('a password is saved, and said to be, when the sign-in server fails right after', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  await open(page, '/admin/settings/account');
  await button(page, 'Change password').click();
  const field = page.getByLabel('New password', { exact: true });
  await field.fill(LAST_PASSWORD);
  await page.getByRole('button', { name: 'Save password', exact: true }).click();
  await expect(field).toBeHidden();
  const saved = main(page).getByText('Your password is saved.');
  await atEverySize(page, () => expect(saved).toBeVisible());
  await expect(button(page, 'Change password')).toBeVisible();

  await page.reload();
  await expect(button(page, 'Try again')).toBeVisible();
});

test('an AI key stays typed until its save is confirmed', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await open(page, '/admin/settings/ai');
  const key = main(page).getByLabel('API key', { exact: true });
  const answersCome = await loseAnswers(page, '/admin/settings/ai');
  await key.fill(KEY);
  await button(page, 'Save').click();
  await expectUnsure(page);
  await expect(key).toHaveValue(KEY);

  await answersCome();
  // The lost save did change the key, and the page is not told whether it is the same one.
  await button(page, 'Save').click();
  await expect(main(page).getByRole('alert')).toContainText('It may have been you');
  await expect(main(page).getByText('Saved, ends in 0001', { exact: true })).toBeVisible();
  await expect(main(page).getByLabel('New API key', { exact: true })).toHaveValue(KEY);

  await button(page, 'Save').click();
  await expect(main(page).getByText('Saved.', { exact: true })).toBeVisible();
  await expect(main(page).getByText('Saved, ends in 0001', { exact: true })).toBeVisible();
  expect(await page.content()).not.toContain(KEY);
});

test('a mail account and a test email each say what may have happened', async ({
  page,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  await open(page, '/admin/settings/email');
  const answersCome = await loseAnswers(page, '/admin/settings/email');
  await main(page).getByLabel('Email address', { exact: true }).fill('courses@example.org');
  await main(page).getByLabel('App password', { exact: true }).fill(PASSWORD);
  await main(page).getByLabel('Sender name').fill('Courses');
  await button(page, 'Send me a test email').click();
  await expectUnsure(page, 'the test email may have been sent. Check your inbox.');
  await button(page, 'Save').click();
  await expectUnsure(page);

  await answersCome();
  await button(page, 'Save').click();
  // The first save reached the API. Confirm the warning before replacing the saved password.
  await expect(main(page).getByRole('alert')).toContainText(
    'Your password would replace the saved one.',
  );
  await expect(main(page).getByLabel('App password', { exact: true })).toHaveValue(PASSWORD);
  await button(page, 'Save').click();
  await expect(main(page).getByRole('status')).toContainText('Saved.');
});
