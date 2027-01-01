import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage, HOME_HEADING } from '../../../pages/admin-shell-page';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of the search in the admin menu', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell();
  const button = page.getByRole('button', { name: 'Search everything' });
  await expect(button).toBeVisible();
  await expect(shell.heading(HOME_HEADING)).toBeVisible();
  await takePicture(page, 'search-1-button-in-menu');

  await button.click();
  const window = page.getByRole('dialog', { name: 'Search', exact: true });
  const field = window.getByRole('combobox', { name: 'Search everything' });
  await field.fill('sa');
  await expect(window.getByRole('group', { name: 'Courses' })).toContainText('safety');
  await expect(window.getByRole('group', { name: 'People' })).toContainText(/sa/i);
  await takePicture(page, 'search-2-results');

  await field.fill('audit');
  await expect(window.getByRole('option', { name: /^Audit log/ })).toBeVisible();
  await expect(window.getByRole('group', { name: 'Courses' })).toHaveCount(0);
  await takePicture(page, 'search-3-finds-a-page');
});

test('pictures of the weekly email to managers', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/email');
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  const finished = main.getByRole('checkbox', { name: 'Who finished a course' });
  const saved = async (change: () => Promise<void>) => {
    const answer = page.waitForResponse((response) => response.request().method() === 'POST');
    await change();
    await (await answer).finished();
  };
  await saved(() => toggle.click());
  await expect(finished).not.toBeChecked();
  await takePicture(page, 'weekly-email-1-off', finished);
  await saved(() => finished.check());
  await page.reload();
  await expect(finished).toBeChecked();
  await takePicture(page, 'weekly-email-2-on', finished);
});
