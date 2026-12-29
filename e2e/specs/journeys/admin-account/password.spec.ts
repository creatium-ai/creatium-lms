import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const PATH = '/admin/settings/account';
const SHORTEST = 'Use at least 8 characters.';

test('back from signing in again, the form opens once and gives the focus to its button', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  await page.goto(`${PATH}?password=1`);
  const form = page.getByRole('dialog', { name: 'Change password' });
  await expect(form.getByLabel('New password', { exact: true })).toBeFocused();
  await expect(page).toHaveURL((url) => url.pathname + url.search === PATH);
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
  const change = page.getByRole('button', { name: 'Change password' });
  await expect(change).toBeFocused();

  await page.reload();
  await expect(change).toBeVisible();
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
  await expect(form).toBeHidden();
});

test('a short password is explained once, at every size', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`${PATH}?password=1`);
  const form = page.getByRole('dialog', { name: 'Change password' });
  await form.getByLabel('New password', { exact: true }).fill('short');
  await form.getByRole('button', { name: 'Save password' }).click();
  await atEverySize(page, () => expect(form.getByText(SHORTEST)).toHaveCount(1));
});
