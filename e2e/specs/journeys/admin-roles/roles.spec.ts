import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectNoSharedTaps, expectTouchTarget } from '../../../helpers/targets';
import { UNITS } from '../../../mock-api/org-tree-data';

const ROLES_PATH = '/admin/roles';
const HEADING = 'Who can do what';
// The mock API puts this in every error message; the page must never show an API's words.
const RAW_API_TEXT = 'must never reach the page';

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${ROLES_PATH}${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}
const main = (page: Page): Locator => page.getByRole('main');
const roleCards = (page: Page): Locator =>
  main(page).getByRole('navigation', { name: 'Roles' }).getByRole('link');
const roleCard = (page: Page, name: string): Locator =>
  roleCards(page).filter({ hasText: new RegExp(`^${name}`) });
const region = (page: Page, name: string): Locator => main(page).getByRole('region', { name });

async function expectSound(page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expect(main(page).getByText(RAW_API_TEXT)).toHaveCount(0);
}

/** Opens the search for who gets the role that is picked. */
const giveThis = (page: Page): Promise<void> =>
  main(page).getByRole('button', { name: 'Give this role' }).click();

async function pickPerson(page: Page, field: string, text: string, name: string): Promise<void> {
  await main(page)
    .getByRole('button', { name: new RegExp(`^${field}`) })
    .click();
  await page.getByRole('combobox', { name: 'Find a person' }).fill(text);
  await page.getByRole('option', { name: new RegExp(name) }).click();
}

test.describe('the roles screen', () => {
  test('an IT admin sees who holds each role and what each may do', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    await signInAs('it-admin');
    await open(page);

    await test.step('a role is picked once, at the top, and the page says how many hold each', async () => {
      await expect(main(page).getByRole('heading', { level: 1, name: 'Roles' })).toBeVisible();
      await expect(roleCards(page)).toHaveText([
        /^Admin3 people$/,
        /^Creator\d+ people$/,
        /^Manager\d+ people$/,
        /^Learner\d+\+? people$/,
        /^Auditor1 person$/,
      ]);
      await expect(roleCard(page, 'Admin')).toHaveAttribute('aria-current', 'true');
      await expect(main(page).getByRole('tab')).toHaveCount(0);
      if (isMobile) {
        await expectTouchTarget(roleCard(page, 'Creator'), 'a role card');
      }
      await expect(region(page, 'Admin').getByText(/^Runs the whole LMS/)).toBeVisible();
      await expect(
        main(page).getByRole('list', { name: 'What Admin may do' }).getByRole('listitem'),
      ).toHaveCount(7);
      await expectSound(page);
    });

    await test.step('the roles side by side are a click away', async () => {
      await main(page).getByText('More about roles').click();
      await expect(main(page).getByRole('heading', { name: 'Roles come from' })).toBeVisible();
      if (!isMobile) {
        const table = main(page).getByRole('table', { name: HEADING });
        await expect(table.getByRole('columnheader', { name: /^Admin 3/ })).toBeVisible();
        await expect(table.getByRole('columnheader', { name: /^Learner \d+/ })).toBeVisible();
        await expect(table.getByRole('row', { name: /^Platform settings/ })).toBeVisible();
      }
      await expectSound(page);
    });

    await test.step('the admins are listed once each, with where the role came from', async () => {
      const list = main(page).getByRole('list', { name: 'People with the Admin role' });
      await expect(list.getByRole('listitem')).toHaveCount(3);
      await expect(list.getByText('Deactivated')).toBeVisible();
      await expect(list.getByText(/Given by the first setup/)).toBeVisible();
    });

    await test.step('another role is one press away, and its address can be shared', async () => {
      await roleCard(page, 'Creator').focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\?role=author$/);
      await expect(
        main(page).getByRole('list', { name: 'People with the Creator role' }),
      ).toBeVisible();
      await expect(roleCard(page, 'Creator')).toHaveAttribute('aria-current', 'true');
      await expect(
        main(page).getByRole('list', { name: 'What Creator may do' }).getByRole('listitem'),
      ).toHaveText(['Take courses', 'Add courses']);
      await expectSound(page);
    });

    await test.step('the learners are those with no role, with nothing to give', async () => {
      await roleCard(page, 'Learner').click();
      await expect(page).toHaveURL(/\?role=none$/);
      const learners = main(page).getByRole('list', { name: 'People with no role' });
      await expect(learners.getByRole('listitem').first()).toBeVisible();
      await expect(main(page).getByRole('button', { name: 'Give this role' })).toHaveCount(0);
      await expect(learners.getByRole('button')).toHaveCount(0);
      await expectSound(page);
    });
  });

  test('a name stands close to its email, and still takes a thumb', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    await signInAs('it-admin');
    await open(page, '?role=author');
    const holders = main(page).getByRole('list', { name: 'People with the Creator role' });
    const name = holders.getByRole('link').first();
    const [nameBox, emailBox] = await Promise.all([
      name.boundingBox(),
      holders
        .getByText(/@example\.org$/)
        .first()
        .boundingBox(),
    ]);
    const middle = (box: typeof nameBox): number => box!.y + box!.height / 2;
    expect(middle(emailBox) - middle(nameBox), 'from line to line').toBeLessThanOrEqual(24);
    if (isMobile) {
      await expectTouchTarget(name, 'a name');
      await expectNoSharedTaps(holders.locator('a, button').filter({ visible: true }));
    }
  });

  test('an admin gives a role after saying yes, then removes it', async ({ page, signInAs }) => {
    await signInAs('admin');
    await open(page, '?role=author');

    await test.step('giving asks first', async () => {
      await giveThis(page);
      await pickPerson(page, 'Give the Creator role', 'mbeki', 'Grace Mbeki');
      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByText('Give Grace Mbeki the Creator role?')).toBeVisible();
      await expectNoA11yViolations(page);
      await dialog.getByRole('button', { name: 'Give role' }).click();
      await expect(
        main(page).getByRole('status').filter({ hasText: 'Grace Mbeki now has the Creator role.' }),
      ).toBeVisible();
      const list = main(page).getByRole('list', { name: 'People with the Creator role' });
      await expect(list.getByRole('link', { name: 'Grace Mbeki' })).toBeVisible();
    });

    await test.step('removing asks first, and the page says what was done', async () => {
      const remove = main(page).getByRole('button', {
        name: 'Remove the Creator role from Grace Mbeki',
      });
      const dialog = page.getByRole('alertdialog');
      await remove.click();
      await expect(dialog.getByText('Take the Creator role from Grace Mbeki?')).toBeVisible();
      await expect(dialog.getByText(/can no longer make or publish courses/)).toBeVisible();
      await expectNoA11yViolations(page);
      // The focus is on the safe answer, so Enter after a wrong tap changes nothing.
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(remove).toBeVisible();

      await remove.click();
      await dialog.getByRole('button', { name: 'Remove role' }).click();
      await expect(
        main(page)
          .getByRole('status')
          .filter({ hasText: 'Grace Mbeki no longer has the Creator role.' }),
      ).toBeVisible();
      await expectSound(page);
    });
  });

  test('an admin takes the Admin role from the admin of the first setup', async ({
    page,
    signInAs,
  }) => {
    await signInAs('admin');
    await open(page);
    const list = main(page).getByRole('list', { name: 'People with the Admin role' });
    await list.getByRole('button', { name: 'Remove the Admin role from Asha Rao' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove role' }).click();
    await expect(
      main(page).getByRole('status').filter({ hasText: 'Asha Rao no longer has the Admin role.' }),
    ).toBeVisible();
    await expect(list.getByRole('link', { name: 'Asha Rao' })).toHaveCount(0);
    await expectSound(page);
  });

  test('an admin cannot remove their own last role that manages roles', async ({
    page,
    signInAs,
  }) => {
    await signInAs('admin');
    await open(page, '?role=admin');
    await expect(
      main(page).getByText(/This is your last role that lets you manage roles/),
    ).toBeVisible();
    await expect(
      main(page).getByRole('button', { name: /^Remove the Admin role from Priya Shah/ }),
    ).toHaveCount(0);
  });

  test('an admin manages who manages a unit', async ({ page, signInAs, isMobile }) => {
    await signInAs('admin');
    await open(page);
    const units = region(page, 'Managers over a unit');
    await expect(units).toHaveCount(0);
    await roleCard(page, 'Manager').click();

    await test.step('choosing a unit lists its managers and where each came from', async () => {
      await units.getByRole('button', { name: /^Choose a unit/ }).click();
      await page.getByRole('combobox', { name: 'Choose a unit' }).fill('operations');
      await page.getByRole('option', { name: /^Operations$/ }).click();
      await expect(page).toHaveURL(new RegExp(`\\?role=manager&unit=${UNITS.operations}`));
      const list = units.getByRole('list', { name: 'Managers of Operations' });
      await expect(list.getByRole('listitem')).toHaveCount(2);
      await expect(list.getByText(/cannot be removed here/)).toBeVisible();
      await expectSound(page);
    });

    await test.step('making someone a manager asks first', async () => {
      await pickPerson(page, 'Make someone a manager of this unit', 'okafor', 'Daniel Okafor');
      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByText('Make Daniel Okafor a manager of Operations?')).toBeVisible();
      await dialog.getByRole('button', { name: 'Make manager' }).click();
      await expect(units.getByText('Daniel Okafor is now a manager of this unit.')).toBeVisible();
    });

    await test.step('removing a manager says so', async () => {
      const remove = units.getByRole('button', {
        name: 'Remove Grace Mbeki as a manager of Operations',
      });
      if (isMobile) {
        await expectTouchTarget(remove, 'remove a manager');
      }
      await remove.click();
      const dialog = page.getByRole('alertdialog');
      await expect(
        dialog.getByText('Remove Grace Mbeki as a manager of Operations?'),
      ).toBeVisible();
      await dialog.getByRole('button', { name: 'Remove manager' }).click();
      await expect(
        units.getByText('Grace Mbeki is no longer a manager of this unit.'),
      ).toBeVisible();
      await expectSound(page);
    });
  });

  test('a unit that does not exist is said plainly', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, '?unit=33333333-3333-4333-8333-0000000000ff');
    await expect(
      region(page, 'Managers over a unit').getByText(/This unit no longer exists/),
    ).toBeVisible();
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
