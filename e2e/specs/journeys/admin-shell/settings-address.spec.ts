import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import type { Persona } from '../../../mock-api/personas';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

const SETTINGS = '/admin/settings';

// Who types the address, and where it leads: the tabs, or the one page that is theirs.
const LED: readonly [Persona, string, string | RegExp][] = [
  ['it-admin', '/admin/settings', 'Settings'],
  ['admin', '/admin/settings', 'Settings'],
  ['manager', '/admin/settings/account', 'Your account'],
  ['author', '/admin/settings/account', 'Your account'],
  ['unit-manager', '/admin/settings/account', 'Your account'],
  ['auditor', '/admin/settings/audit-log', 'Audit log'],
];

for (const [persona, path, heading] of LED) {
  test(`${persona}: the Settings address leads to ${path}`, async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs(persona);
    await shell.open(SETTINGS);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(shell.heading(heading)).toBeVisible();
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
  });
}

// Who may open no Settings page, and what they are told instead.
const NOT_LED: readonly [Persona, string][] = [['learner', 'You do not have admin access']];

for (const [persona, heading] of NOT_LED) {
  test(`${persona}: the Settings address says "${heading}"`, async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs(persona);
    await shell.open(SETTINGS);
    await expect(page).toHaveURL(new RegExp(`${SETTINGS}$`));
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText('This page does not exist')).toHaveCount(0);
    await expect(shell.settingsTabs).toHaveCount(0);
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
  });
}

// Links kept from before Settings had four tabs.
const KEPT: readonly [string, string][] = [
  ['general', 'Company name'],
  ['audit-log', 'Audit log'],
  ['sign-in', 'Settings'],
  ['ai', 'AI provider'],
  ['ai-coach', 'AI coach'],
  ['creatium', 'Creatium'],
  ['connectors', 'Connectors'],
  ['mcp', 'Claude and ChatGPT'],
  ['meetings', 'Online meetings'],
  ['outside-tools', 'Outside tools'],
  ['webhooks', 'Webhooks'],
  ['account', 'Your account'],
];

test('every address of a settings page from before still opens it', async ({ page, signInAs }) => {
  const shell = new AdminShellPage(page);
  await signInAs('admin');
  for (const [name, heading] of KEPT) {
    await shell.open(`${SETTINGS}/${name}`);
    await expect(page).toHaveURL(new RegExp(`${SETTINGS}/${name}$`));
    await expect(shell.heading(heading)).toBeVisible();
  }
});
