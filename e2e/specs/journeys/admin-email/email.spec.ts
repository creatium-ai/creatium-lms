import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';
import { InvitePage } from '../../../pages/invite-page';
import { PeoplePage } from '../../../pages/people-page';

const PATH = '/admin/settings/email';
const ACCOUNT = 'courses@example.org';
const TEST_PASSWORD = 'only for the mock';

test('an admin can skip email, try it, save it and return to invite links', async ({
  page,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  const people = new PeoplePage(page);
  const invite = new InvitePage(page);
  const main = page.getByRole('main');
  const testMail = main.getByRole('button', { name: 'Send me a test email' });
  const password = main.getByLabel('App password', { exact: true });
  const remove = main.getByRole('button', { name: 'Remove', exact: true });

  await people.openList();
  await invite.openButton.click();
  await invite.dialog.getByRole('link', { name: 'Set up email' }).click();
  await expect(page).toHaveURL(PATH);
  await main.getByRole('radio', { name: 'Microsoft 365' }).click();
  await expect(main.getByLabel('Server', { exact: true })).toHaveCount(0);
  await main.getByLabel('Email address', { exact: true }).fill(ACCOUNT);
  await password.fill(TEST_PASSWORD);
  await main.getByLabel('Sender name').fill('Courses');
  await expect(main.getByLabel('Sender address')).toHaveValue(ACCOUNT);
  await testMail.click();
  await expect(main.getByRole('status')).toContainText('Test email sent');
  await expect(remove).toHaveCount(0);

  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main.getByRole('status')).toContainText('Saved.');
  // It needs email, so it is offered from here on.
  await expect(main.getByRole('switch', { name: 'Course emails' })).toBeVisible();
  await expect(password).toHaveValue('');
  await main.getByRole('link', { name: 'Company' }).click();
  await main.getByRole('link', { name: `Email ${ACCOUNT}` }).click();
  await expect(page).toHaveURL(PATH);
  await page.reload();
  await expect(main.getByRole('radio', { name: 'Microsoft 365' })).toBeChecked();
  await expect(password).toHaveValue('');
  expect(await page.content()).not.toContain(TEST_PASSWORD);
  await atEverySize(page, async () => {
    await expect(testMail).toBeVisible();
  });

  await remove.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(main.getByRole('status')).toContainText('Removed.');
  await people.openList();
  await invite.openButton.click();
  await expect(invite.dialog.getByRole('link', { name: 'Set up email' })).toBeVisible();
});

test('an install that cannot keep a password says whom to ask, and names no server setting', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured', needsKey: true });
  await page.goto(PATH);
  const main = page.getByRole('main');
  await atEverySize(page, async () => {
    await expect(main).toContainText('Ask whoever runs your server to finish setting it up');
    await expect(main).not.toContainText(/[A-Z]+_[A-Z]+/);
  });
});
