import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickIcon } from '../../../helpers/brand';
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
  await pickIcon(page);

  // The account menu is drawn over dialogs, so it has to close for the question.
  await shell.accountButton('Asha Rao').click();
  await page.getByRole('menuitem', { name: 'Your account' }).click();
  await expect(question).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await question.getByRole('button', { name: 'Stay here' }).click();
  await expect(shell.accountButton('Asha Rao')).toBeFocused();
  await expect(brand.publish).toBeEnabled();

  await goToPeople();
  await expect(question).toBeVisible();
  await expectNoA11yViolations(page);
  await question.getByRole('button', { name: 'Stay here' }).click();
  await expect(question).toHaveCount(0);
  await expect(brand.publish).toBeEnabled();

  await goToPeople();
  await question.getByRole('button', { name: 'Leave' }).click();
  await expect(shell.heading('People')).toBeVisible();
});

test('a color is saved before another page opens, and nothing is asked', async ({
  page,
  signInAs,
}) => {
  const [shell, brand] = [new AdminShellPage(page), new BrandPage(page)];
  await signInAs('it-admin');
  await shell.openShell('/admin/brand');
  await page.getByRole('radio', { name: 'Navy and orange' }).check();
  await shell.accountButton('Asha Rao').click();
  await page.getByRole('menuitem', { name: 'Your account' }).click();
  await expect(page).not.toHaveURL(/\/admin\/brand/);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await brand.open();
  await expect(page.getByRole('radio', { name: 'Navy and orange' })).toBeChecked();
});
