import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the search finds people, pages and notifications, and opens each with the keyboard', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('it-admin');
  const sent = await request.post(`http://localhost:${MOCK_API_PORT}/admin/notifications`, {
    headers: { authorization: `Bearer ${token}` },
    data: { title: 'Ladder week', message: 'Hold on.', audience: { kind: 'everyone' } },
  });
  expect(sent.ok()).toBe(true);
  const shell = new AdminShellPage(page);
  const window = page.getByRole('dialog', { name: 'Search', exact: true });
  const field = window.getByRole('combobox', { name: 'Search everything' });
  await shell.openShell();

  await page.keyboard.press('Control+k');
  await expect(field).toBeFocused();
  await expectNoA11yViolations(page);
  await field.fill('farid');
  await expect(window.getByRole('group', { name: 'People' })).toContainText('Farid Haddad');
  await expectNoA11yViolations(page);
  await field.press('Enter');
  await expect(page).toHaveURL(/\/admin\/people\/[0-9a-f-]{36}$/);
  await expect(window).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await field.fill('audit');
  await expect(window.getByRole('option', { name: /^Audit log/ })).toBeVisible();
  await field.press('Enter');
  await expect(shell.heading('Audit log')).toBeVisible();

  await page.keyboard.press('Control+k');
  await field.fill('ladder');
  await window.getByRole('option', { name: /^Ladder week/ }).click();
  await expect(page).toHaveURL('/admin/settings/notifications');
  await expect(shell.main).toContainText('Ladder week');
});

test('a low window has the search in the account menu', async ({ page, signInAs }) => {
  await page.setViewportSize({ width: 1024, height: 622 });
  await signInAs('admin');
  const shell = new AdminShellPage(page);
  await shell.openShell();
  const account = shell.accountButton('Priya Shah');
  await account.click();
  await page.getByRole('menuitem', { name: /^Search/ }).click();
  const field = page.getByRole('combobox', { name: 'Search everything' });
  await expect(field).toBeFocused();
  await field.press('Escape');
  await expect(account).toBeFocused();
});

test('the button of a phone opens the search, and focus comes back to it', async ({
  page,
  signInAs,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell();
  const button = shell.bar.getByRole('button', { name: 'Search everything' });
  await button.click();
  await page.getByRole('combobox', { name: 'Search everything' }).press('Escape');
  await expect(button).toBeFocused();
});
