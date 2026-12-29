import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { AdminShellPage, HOME_HEADING } from '../../../pages/admin-shell-page';
import { PeoplePage } from '../../../pages/people-page';

const NO_ACCESS = 'You do not have access to this page';
const CLOSED = [
  '/admin/courses',
  '/admin/courses/new',
  '/admin/people/new',
  '/admin/roles',
  '/admin/brand',
  '/admin/settings/connectors',
  '/admin/settings/sign-in',
];

test.describe('an auditor', () => {
  test('reads people, progress and the audit log', async ({ page, signInAs, isMobile }) => {
    const shell = new AdminShellPage(page);
    await signInAs('auditor');
    await shell.openShell();
    await expect(shell.heading(HOME_HEADING)).toBeVisible();
    await expect(shell.section('Recent activity').getByRole('listitem').first()).toBeVisible();
    if (!isMobile) {
      expect(await shell.menuLabels()).toEqual([
        'Home',
        'People',
        'Teams',
        'Analytics',
        'Settings',
      ]);
    }

    await test.step('settings are the audit log, all they may open there', async () => {
      await shell.openShell('/admin/settings');
      await expect(page).toHaveURL(/\/admin\/settings\/audit-log$/);
      await expect(shell.settingsTabs).toHaveCount(0);
      await expect(shell.heading('Audit log')).toBeVisible();
      await expect(
        shell.main.getByRole('listitem').filter({ hasText: 'the Manager role' }).first(),
      ).toBeVisible();
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
    });

    await test.step('progress opens', async () => {
      await shell.openShell('/admin/analytics');
      await expect(shell.main.getByRole('link', { name: /Data privacy/ }).first()).toBeVisible();
    });
  });

  test('is offered no change on people and teams', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('auditor');
    await people.openList('?q=haddad');
    await expect(people.inviteButton).toHaveCount(0);
    await people.person('Farid Haddad').click();
    await expect(people.heading('Farid Haddad')).toBeVisible();
    await expect(people.main.getByText('You can see people, but not change them.')).toBeVisible();
    await expect(people.main.getByRole('button')).toHaveCount(0);
    await expect(people.main.getByRole('switch')).toHaveCount(0);
    await new AdminShellPage(page).openShell('/admin/organisation');
    await expect(
      people.main.getByRole('button', { name: /^(Add|Delete|Rename|Move)/ }),
    ).toHaveCount(0);
  });

  test('cannot open the pages where things are changed', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('auditor');
    for (const path of CLOSED) {
      await shell.open(path);
      await expect(shell.heading(NO_ACCESS), path).toBeVisible();
    }
  });
});

test('the roles page says what an auditor may do, and offers the role to nobody new', async ({
  page,
  signInAs,
  isMobile,
}) => {
  await signInAs('admin');
  await new AdminShellPage(page).openShell('/admin/roles?role=auditor');
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: /^Auditor/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(
    main.getByRole('list', { name: 'What Auditor may do' }).getByRole('listitem'),
  ).toHaveText(['Take courses', 'See progress', /^People, teams and roles.*Read$/, 'Audit log']);
  if (!isMobile) {
    await main.getByText('More about roles').click();
    const heads = main.getByRole('table', { name: 'Who can do what' }).getByRole('columnheader');
    await expect(heads.last()).toContainText('Auditor');
  }
  await expect(main.getByRole('button', { name: /^Remove the Auditor role/ })).toHaveCount(1);
  await expect(main.getByRole('button', { name: 'Give this role' })).toHaveCount(0);
});
