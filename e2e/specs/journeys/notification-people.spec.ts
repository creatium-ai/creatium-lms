import { expect, test } from '../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../helpers/layout';
import { expectNoA11yViolations } from '../../helpers/a11y';
import { noMockApi } from '../../helpers/mock-api';

test.skip(noMockApi, 'uses the mock directory');

test('choose people, save a group and see only totals', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/notifications');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New notification').click();
  const title = 'Discovery calls';
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'Message' }).fill('Join us on Monday.');
  await page.getByRole('combobox', { name: /Send to/ }).click();
  await page.getByRole('option', { name: 'Choose people' }).click();
  const search = page.getByLabel('Search people');
  await expect(search).toBeFocused();
  await search.fill('Rin');
  const name = 'Rin Vale';
  await page.getByRole('checkbox', { name }).press('Space');
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await button('Save as a group').click();
  await page.getByLabel('Group name').fill('Monday crew');
  await button('Save').click();
  await expect(page.getByText('Saved Monday crew.')).toBeVisible();
  await button('Use 1 person').click();
  await button('Send').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Notification sent.')).toBeVisible();
  await page.locator('summary').filter({ hasText: title }).click();
  await button('How it went').click();
  await expect(page.getByText('1 active person has not opened it')).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
});
