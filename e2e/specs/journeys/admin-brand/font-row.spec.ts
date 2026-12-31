import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the font is only named where nobody can change it', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await new BrandPage(page).open();
  const main = page.getByRole('main');
  const row = main.getByText('Font', { exact: true }).locator('..');
  await expect(row).toHaveText('FontInter');
  await expect(row.locator('svg')).toHaveCount(0);
  await expect(main.getByRole('button', { name: /font/i })).toHaveCount(0);
  await row.hover();
  await expect(row).toHaveCSS('cursor', 'auto');
  await expect(main.getByText('Font', { exact: true })).toHaveCSS('text-decoration-line', 'none');
  await expectNoA11yViolations(page);
});
