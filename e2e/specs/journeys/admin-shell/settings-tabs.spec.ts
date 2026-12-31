import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

/** The rows of each tab that lists pages, and the heading of the page each one opens. */
const SETTINGS = {
  Company: {
    Name: 'Company name',
    'Fields for people': 'Fields for people',
    Email: 'Email',
    'Audit log': 'Audit log',
  },
  AI: { 'AI provider': 'AI provider', 'AI coach': 'AI coach' },
  Connections: {
    Connectors: 'Connectors',
    'Claude and ChatGPT': 'Claude and ChatGPT',
    'Outside tools': 'Outside tools',
  },
};

test('Settings has four tabs of rows, and every row opens its page', async ({ page, signInAs }) => {
  const shell = new AdminShellPage(page);
  const tabs = shell.settingsTabs.getByRole('tab');
  await signInAs('admin');
  await shell.openShell('/admin/settings');
  await expect(shell.heading('Settings')).toBeVisible();
  expect(await tabs.allInnerTexts()).toEqual(['Company', 'Sign-in', 'AI', 'Connections']);

  for (const [tab, rows] of Object.entries(SETTINGS)) {
    await test.step(tab, async () => {
      for (const [row, heading] of Object.entries(rows)) {
        await tabs.filter({ hasText: tab }).click();
        await expect(shell.settingsTabs.getByRole('tab', { selected: true })).toHaveText(tab);
        await shell.settingsRow(row).click();
        await expect(shell.heading(heading)).toBeVisible();
        await shell.settingsBack(tab).click();
        await expect(shell.heading('Settings')).toBeVisible();
      }
      await expectNoA11yViolations(page);
    });
  }
  await tabs.filter({ hasText: 'Sign-in' }).click();
  await expect(shell.main.getByRole('button', { name: /^Ways to sign in/ })).toBeVisible();
});

test('a creator has no company settings', async ({ page, signInAs }) => {
  const shell = new AdminShellPage(page);
  await signInAs('author');
  await shell.open('/admin/settings/mcp');
  await expect(shell.heading('You do not have access to this page')).toBeVisible();
  await expect(shell.settingsTabs).toHaveCount(0);
});
