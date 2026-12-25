import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { chooseAssistants } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'changes the settings of the mock API');

const PATH = '/admin/settings/mcp';

test('an admin turns groups of tools on and off, and they stay so', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell(PATH);
  const group = (name: string) => page.getByRole('switch', { name, exact: true });
  const ask = page.getByRole('alertdialog');
  await test.step('what is about other people starts off, and can be read before', async () => {
    await expect(group('Own learning')).toBeChecked();
    await expect(group('Courses')).toBeChecked();
    await expect(group('People and teams')).not.toBeChecked();
    await expect(group('Progress and reports')).not.toBeChecked();
    await shell.main.getByRole('button', { name: '6 tools People and teams' }).click();
    const tools = shell.main.getByRole('list', { name: 'People and teams' });
    await expect(tools.getByRole('listitem')).toHaveCount(6);
  });

  await test.step('one is turned on', async () => {
    await group('People and teams').click();
    await expect(ask).toContainText('Each person gets only what their role allows.');
    await ask.getByRole('button', { name: 'Turn on' }).click();
    await expect(group('People and teams')).toBeChecked();
  });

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
    await expect(group('Progress and reports')).not.toBeChecked();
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
  await chooseAssistants(request, token, { groups: [{ id: 'learning', on: false }] });
  await page.getByRole('switch', { name: 'Courses', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Another admin changed these settings.')).toBeVisible();
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('switch', { name: 'Own learning' })).not.toBeChecked();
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
