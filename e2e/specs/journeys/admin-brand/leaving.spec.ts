import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

test('Brand asks before another page takes changes that are not live yet', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const [shell, brand] = [new AdminShellPage(page), new BrandPage(page)];
  const goToPeople = async (): Promise<void> => {
    if (isMobile && !(await shell.drawer.isVisible())) {
      await shell.openMenuButton.click();
    }
    await shell.menuLink('People').click();
  };
  const question = page.getByRole('alertdialog', { name: 'Leave without publishing?' });
  await signInAs('it-admin');
  await shell.openShell('/admin/brand');
  await brand.look('Room').check({ force: true });

  await goToPeople();
  await expect(question).toBeVisible();
  await expectNoA11yViolations(page);
  await question.getByRole('button', { name: 'Stay here' }).click();
  await expect(question).toHaveCount(0);
  await expect(brand.look('Room')).toBeChecked();

  await goToPeople();
  await question.getByRole('button', { name: 'Leave' }).click();
  await expect(shell.heading('People')).toBeVisible();
});
