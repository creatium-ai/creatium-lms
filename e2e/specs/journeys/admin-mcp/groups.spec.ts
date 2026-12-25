import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { chooseAssistants } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'changes the settings of the mock API');

const PATH = '/admin/settings/mcp';
const GROUPS = ['Own learning', 'Courses', 'People and teams', 'Progress and reports'];

test('an admin turns off a group of tools, and it stays off', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell(PATH);
  const group = (name: string) => page.getByRole('switch', { name, exact: true });
  const ask = page.getByRole('alertdialog');
  for (const name of GROUPS) {
    await expect(group(name)).toBeChecked();
  }

  await test.step('the tools of a group can be read first', async () => {
    await shell.main.getByRole('button', { name: '10 tools Courses' }).press('Enter');
    const tools = shell.main.getByRole('list', { name: 'Courses' });
    await expect(tools.getByRole('listitem')).toHaveCount(10);
    await expect(tools.getByText('Changes', { exact: true })).toHaveCount(7);
    await expectSound(page);
  });

  await test.step('it asks before it changes anything', async () => {
    await group('Courses').click();
    await expect(ask).toContainText('Turn off Courses?');
    await expectSound(page);
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(group('Courses')).toBeChecked();
  });

  await test.step('off is off after a reload, and the others are as they were', async () => {
    await group('Courses').click();
    await ask.getByRole('button', { name: 'Turn off' }).click();
    await expect(group('Courses')).not.toBeChecked();
    await page.reload();
    await expect(group('Courses')).not.toBeChecked();
    await expect(group('People and teams')).toBeChecked();
    await expect(page.getByRole('switch', { name: 'ChatGPT' })).toBeChecked();
  });

  await test.step('while all assistants are off no group can be turned', async () => {
    await page.getByRole('switch', { name: 'Assistants' }).click();
    await ask.getByRole('button', { name: 'Turn off' }).click();
    await expect(group('Own learning')).toBeDisabled();
    await expect(group('Own learning')).toHaveAccessibleDescription(
      'Turn this on to use ChatGPT or Claude.',
    );
  });
});

test('a change that another admin made meanwhile is not written over', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('it-admin');
  await new AdminShellPage(page).openShell(PATH);
  await chooseAssistants(request, token, { groupsOff: ['progress'] });
  await page.getByRole('switch', { name: 'Courses', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Another admin changed these settings.')).toBeVisible();
  await page.getByRole('link', { name: 'Reload' }).click();
  await expect(page.getByRole('switch', { name: 'Progress and reports' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Courses', exact: true })).toBeChecked();
});

test('the groups fit at every size, closed and open', async ({ page, signInAs }) => {
  test.setTimeout(120_000);
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell(PATH);
  await atEverySize(page, async () => {
    await expect(page.getByRole('switch', { name: 'Courses', exact: true })).toBeVisible();
  });
  await shell.main.getByRole('button', { name: '10 tools Courses' }).click();
  await atEverySize(page, async () => {
    await expect(shell.main.getByRole('list', { name: 'Courses' })).toBeVisible();
  });
});
