import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlMcp } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'turns assistants off in the mock API');
test.setTimeout(120_000);

test('a server without assistants says who can turn them on, and shows no dead switch', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('it-admin');
  await controlMcp(request, token, { serverEnabled: false });
  const shell = new AdminShellPage(page);
  await shell.openShell('/admin/settings/mcp');
  await atEverySize(page, async () => {
    await expect(shell.main.getByText('Assistants are off on this server')).toBeVisible();
    await expect(shell.main.getByText(/Ask the person who runs it/)).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Guide' })).toBeVisible();
  });

  await controlMcp(request, token, { serverEnabled: true });
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Assistants' })).toBeEnabled();
  await expect(shell.main.getByText('Assistants are off on this server')).toHaveCount(0);
});
