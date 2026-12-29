import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { controlSignIn } from '../../../helpers/sign-in-api';
import { expectSound } from '../../../helpers/sound';

const GROUP = '/Learning and Development/Course authors';
const TOLD = `What ${GROUP} gives was changed after you opened it, so nothing was saved.`;

test.skip(noMockApi, 'signs in through the mock API');

const row = (page: Page) =>
  page
    .getByRole('list', { name: 'Groups that give a role' })
    .getByRole('listitem')
    .filter({ hasText: GROUP });

test('a role another admin gave a group meanwhile is not changed or removed unseen', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('it-admin');
  const elsewhere = (role: 'manager' | 'auditor') =>
    controlSignIn(request, token, { op: 'role', groupPath: GROUP, role });
  await page.goto('/admin/settings/sign-in');
  await page.getByRole('button', { name: /^Roles from groups/ }).press('Enter');
  await expect(row(page)).toContainText('Creator');

  await test.step('a change from the old page', async () => {
    await row(page)
      .getByRole('button', { name: /^Change role/ })
      .click();
    await elsewhere('manager');
    await page.getByRole('dialog').getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: /^Admin/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save role' }).click();
    await expect(page.getByRole('alert').filter({ hasText: TOLD })).toBeInViewport();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page)).toContainText('Manager');
    await expectSound(page);
  });

  await test.step('a removal from the old page', async () => {
    await elsewhere('auditor');
    await row(page)
      .getByRole('button', { name: /^Remove/ })
      .click();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('The Manager role');
    await question.getByRole('button', { name: 'Remove mapping' }).click();
    await expect(page.getByRole('alert').filter({ hasText: TOLD })).toBeInViewport();
    await expect(row(page)).toContainText('Auditor');
  });

  await test.step('a removal of what the page shows now', async () => {
    await row(page)
      .getByRole('button', { name: /^Remove/ })
      .click();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('The Auditor role');
    await question.getByRole('button', { name: 'Remove mapping' }).click();
    await expect(row(page)).toHaveCount(0);
  });
});
