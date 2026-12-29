import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';

const AUDIT_PATH = '/admin/settings/audit-log';
const ALL_RECORDS = 87;
/** A search the mock answers but does not count, as when counting takes too long. */
const NOT_COUNTED = 'from=2002-01-01T00:00:00.000Z';

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${AUDIT_PATH}${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}
const main = (page: Page): Locator => page.getByRole('main');
const records = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Audit records' }).getByRole('listitem');
const pages = (page: Page): Locator =>
  main(page).getByRole('navigation', { name: 'Pages of the audit log' });
const button = (page: Page, name: string): Locator =>
  pages(page).getByRole('button', { name, exact: true });

async function choose(page: Page, size: string): Promise<void> {
  await pages(page).getByRole('combobox', { name: 'Rows per page' }).click();
  await page.getByRole('option', { name: size, exact: true }).click();
}

test.describe('the pages of the audit log', () => {
  test('say which records these are, of how many', async ({ page, signInAs, isMobile }) => {
    await signInAs('it-admin');
    await open(page);

    await test.step('on the first page', async () => {
      await expect(pages(page)).toContainText(`1\u201350 of ${ALL_RECORDS}`);
      await expect(pages(page)).toContainText('Page 1 of 2');
      await expect(pages(page).getByText('Showing')).toBeVisible({ visible: !isMobile });
      await expect(button(page, 'Previous page')).toBeDisabled();
      if (isMobile) {
        await expectTouchTarget(button(page, 'Next page'), 'the way to older records');
      }
    });

    await test.step('on the second, with the keyboard on its first record', async () => {
      await button(page, 'Next page').click();
      await expect(page).toHaveURL(/after=.*page=2/);
      await expect(records(page)).toHaveCount(ALL_RECORDS - 50);
      await expect(main(page).getByRole('region', { name: 'Audit records' })).toBeFocused();
      await expect(pages(page)).toContainText(`51\u201387 of ${ALL_RECORDS}`);
      await expect(button(page, 'Next page')).toBeDisabled();
    });

    await test.step('and back', async () => {
      await button(page, 'Previous page').click();
      await expect(records(page)).toHaveCount(50);
      await expect(pages(page)).toContainText('Page 1 of 2');
    });
  });

  test('hold as many records as asked, and a reload keeps it', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page);
    await choose(page, '25');
    await expect(page).toHaveURL(/size=25/);
    await expect(records(page)).toHaveCount(25);
    await button(page, 'Next page').click();
    await expect(pages(page)).toContainText(`26\u201350 of ${ALL_RECORDS}`);
    await page.reload();
    await expect(pages(page)).toContainText('Page 2 of 4');

    await test.step('another size starts at the first page', async () => {
      await choose(page, '100');
      await expect(records(page)).toHaveCount(ALL_RECORDS);
      await expect(page).not.toHaveURL(/after=/);
      await expect(pages(page)).toContainText('Page 1 of 1');
    });
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
  });

  test('count what the filters leave', async ({ page, signInAs }) => {
    await signInAs('admin');
    await open(page, '?group=roles');
    await expect(pages(page)).toHaveText(/1\u20135 of 5$/);
    await expect(button(page, 'Next page')).toHaveCount(0);
  });

  test('work when the records could not be counted', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, `?${NOT_COUNTED}&size=25`);
    await expect(pages(page)).toContainText('1\u201325');
    await expect(pages(page)).not.toContainText(' of ');
    await button(page, 'Next page').click();
    await expect(pages(page)).toContainText('26\u201350');
    await expect(pages(page)).toContainText('Page 2');
    await button(page, 'Previous page').click();
    await expect(pages(page)).toContainText('Page 1');
    await choose(page, '100');
    await expect(records(page)).toHaveCount(ALL_RECORDS);
    await expectNoA11yViolations(page);
  });

  test('of an older link still open and go on', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, '?after=after-50');
    await expect(records(page)).toHaveCount(ALL_RECORDS - 50);
    await expect(main(page).getByText('37 records on this page')).toBeVisible();
    await button(page, 'First page').click();
    await expect(pages(page)).toContainText('Page 1 of 2');
  });
});
