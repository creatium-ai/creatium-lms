import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';

const AUDIT_PATH = '/admin/settings/audit-log';
const HEADING = 'Audit log';
const PAGE_SIZE = 50;
const ALL_RECORDS = 87;
// The mock API puts this in every error message; the page must never show an API's words.
const RAW_API_TEXT = 'must never reach the page';

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${AUDIT_PATH}${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}
const main = (page: Page): Locator => page.getByRole('main');

/** The records on screen. */
const records = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Audit records' }).getByRole('listitem');

async function expectSound(page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expect(main(page).getByText(RAW_API_TEXT)).toHaveCount(0);
}

test.describe('the audit log', () => {
  test('says who changed what, and how they stand today', async ({ page, signInAs }) => {
    await signInAs('admin');
    await open(page);
    const rows = records(page);

    await test.step('the newest record is first', async () => {
      await expect(main(page).getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
      await expect(rows).toHaveCount(PAGE_SIZE);
      await expect(rows.first()).toContainText('Priya Shah gave Daniel Okafor the Manager role');
      await expectSound(page);
    });

    await test.step('people and connections that are gone are still named', async () => {
      await expect(rows.nth(1)).toContainText('Ines Moreau (removed by directory)');
      await expect(rows.nth(4)).toContainText('Elena Petrova (deactivated)');
      await expect(rows.nth(5)).toContainText('Trial directory (disconnected)');
      await expect(rows.nth(7)).toContainText('a deleted person');
    });

    await test.step('a tool an admin removed is not said to be removed by a directory', async () => {
      const tool = rows.filter({ hasText: 'Practice coach' });
      await expect(tool).toContainText('removed the outside tool Practice coach');
      await expect(tool).not.toContainText('directory');
    });

    await test.step('details name what changed, never the values', async () => {
      await expect(rows.nth(3)).toContainText('Changed: name, email');
    });

    await test.step('a record this version does not know is still shown', async () => {
      await expect(rows.nth(8)).toContainText('Certificate issued');
    });

    await test.step('directory connections with no name are told apart by their time', async () => {
      await expect(rows.nth(14)).toContainText(
        /the directory connection made 14 Oct.*disconnected/,
      );
      await expect(rows.nth(15)).toContainText(/^Directory connection made 3 Nov/);
    });

    await test.step('a team or division is named, also once it is deleted', async () => {
      await expect(rows.nth(10)).toContainText('the Manager role in Sales');
      await expect(rows.nth(11)).toContainText('to a deleted team or division');
      await expect(rows.nth(12)).toContainText('Changed: name, place in the organization');
    });
  });

  test('puts each day under its own heading, with links to what changed', async ({
    page,
    signInAs,
  }) => {
    await signInAs('admin');
    await open(page);
    const days = main(page).getByRole('heading', { level: 2 });
    const times = main(page).getByRole('listitem').getByRole('time');

    await test.step('the newest day is first and holds its own records only', async () => {
      const [first = '', second = ''] = await days.allTextContents();
      expect(first).toMatch(/^(Today|Yesterday)$/);
      expect(second).not.toBe(first);
      const own = main(page).getByRole('list', { name: first }).getByRole('listitem');
      expect(await own.count()).toBeLessThan(PAGE_SIZE);
      await expect(own.first()).toContainText('gave Daniel Okafor the Manager role');
    });

    await test.step('a record says the time, and its heading the day', async () => {
      await expect(times.first()).toHaveText(/^\d\d:\d\d$/);
    });

    await test.step('a team in a sentence opens the team', async () => {
      await main(page).getByRole('link', { name: 'Sales', exact: true }).first().click();
      await expect(page).toHaveURL(/\/admin\/organisation\?unit=/);
    });
  });

  test('pages back through older records', async ({ page, signInAs, isMobile }) => {
    await signInAs('it-admin');
    await open(page);
    const older = main(page).getByRole('button', { name: 'Next' });
    if (isMobile) {
      await expectTouchTarget(older, 'older records');
    }
    await older.click();
    await expect(page).toHaveURL(/after=/);
    await expect(records(page)).toHaveCount(ALL_RECORDS - PAGE_SIZE);
    await expect(main(page).getByRole('region', { name: 'Audit records' })).toBeFocused();
    await expect(older).toBeDisabled();
    await main(page).getByRole('button', { name: 'Previous' }).click();
    await expect(records(page)).toHaveCount(PAGE_SIZE);
  });

  test('narrows the log, and the view can be shared', async ({ page, signInAs }) => {
    await signInAs('admin');
    await open(page);
    const rows = records(page);

    await test.step('by kind of action', async () => {
      await main(page)
        .getByRole('combobox', { name: /^Actions/ })
        .click();
      await page.getByRole('option', { name: 'Roles' }).click();
      await expect(page).toHaveURL(/group=roles/);
      await expect(rows).toHaveCount(5);
      await expect(rows.nth(3)).toContainText('the Manager role in Sales');
    });

    await test.step('by who made the change', async () => {
      await main(page)
        .getByRole('button', { name: /^Who made the change/ })
        .click();
      await page.getByRole('combobox', { name: 'Find a person' }).fill('shah');
      await page.getByRole('option', { name: /Priya Shah/ }).click();
      await expect(rows).toHaveCount(1);
      await expectSound(page);
    });

    await test.step('the same address shows the same records and names the person', async () => {
      await page.reload();
      await expect(rows).toHaveCount(1);
      await expect(
        main(page).getByRole('button', { name: /^Who made the change.*Priya Shah/ }),
      ).toBeVisible();
    });

    await test.step('clearing shows everything again', async () => {
      await main(page).getByRole('link', { name: 'Clear filters' }).click();
      await expect(rows).toHaveCount(PAGE_SIZE);
    });
  });

  test('shows what a coach may read, before and after', async ({ page, signInAs }) => {
    await signInAs('admin');
    await open(page);
    await main(page)
      .getByRole('combobox', { name: /^Actions/ })
      .click();
    await page.getByRole('option', { name: 'AI and data' }).click();
    await expect(page).toHaveURL(/group=ai/);
    const rows = records(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('changed what learner data is shared with');
    await expect(rows.first()).toContainText('Discovery call coach');
    await expect(rows.first()).toContainText('May read: job role, teams, skills to work on');
    await expect(rows.first()).toContainText('Could read before: job role');
    await expectSound(page);
  });

  test('shows what the directory sync did', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page);
    await main(page)
      .getByRole('button', { name: /^Who made the change/ })
      .click();
    await page.getByRole('option', { name: 'Directory sync' }).click();
    await expect(page).toHaveURL(/who=directory/);
    await expect(records(page).first()).toContainText('Head office directory');
  });

  test('a search that takes too long offers a shorter one', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, '?from=2000-01-01T00:00:00.000Z');
    await expect(main(page).getByText('That search takes too long')).toBeVisible();
    await expectSound(page);
    await main(page).getByRole('button', { name: 'Show the last 7 days' }).click();
    await expect(records(page).first()).toContainText('gave Daniel Okafor the Manager role');
    await expect(main(page).getByText('That search takes too long')).toHaveCount(0);
  });

  test('says so when nothing matches', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, '?from=2002-01-01T00:00:00.000Z&to=2002-01-02T00:00:00.000Z');
    await expect(main(page).getByText('No records match')).toBeVisible();
    await expectSound(page);
  });

  test('a manager is told the page is not for them', async ({ page, signInAs }) => {
    await signInAs('manager');
    await open(page);
    await expect(
      main(page).getByRole('heading', { level: 1, name: 'You do not have access to this page' }),
    ).toBeVisible();
  });
});
