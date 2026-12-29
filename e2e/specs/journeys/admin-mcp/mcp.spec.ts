import { test, expect } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const DRAFTS = 'Create and change draft courses';

test('an IT admin controls Claude and ChatGPT without losing provider choices', async ({
  page,
  signInAs,
}) => {
  test.skip(noMockApi, 'Uses an isolated mock account');
  await signInAs('it-admin');
  const shell = new AdminShellPage(page);
  await shell.openShell('/admin/settings/mcp');
  const control = (name: string) => page.getByRole('switch', { name });
  const change = async (name: string) => {
    await control(name).click();
    const dialog = page.getByRole('alertdialog');
    await expectNoA11yViolations(page);
    await dialog.getByRole('button', { name: /^Turn (on|off)$/ }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
  };
  await expect(shell.heading('Claude and ChatGPT')).toBeVisible();
  const viewport = page.viewportSize();
  if (viewport && viewport.width > 768) {
    for (const width of [320, 768, 1366, 1920, 2560]) {
      await page.setViewportSize({ width, height: viewport.height });
      await expectNoHorizontalOverflow(page);
      await expect(control('Assistants')).toBeVisible();
    }
    await page.setViewportSize(viewport);
  }
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await expect(shell.main.getByRole('heading', { name: 'Connect ChatGPT' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await change('Claude');
  await expect(control('Claude')).toBeChecked();
  await expect(
    shell.main.getByRole('heading', { name: 'Connect Claude or ChatGPT' }),
  ).toBeVisible();
  await expect(control(DRAFTS)).not.toBeChecked();
  await change(DRAFTS);
  await expect(control(DRAFTS)).toBeChecked();
  await change('Assistants');
  await expect(control(DRAFTS)).toBeDisabled();
  await expect(control('Claude')).toBeDisabled();
  await expect(control('Claude')).toHaveAccessibleDescription(
    'Turn this on to use ChatGPT or Claude.',
  );
  await page.reload();
  await expect(control('ChatGPT')).toBeDisabled();
  await change('Assistants');
  await expect(control('Claude')).toBeChecked();
  await expect(control('ChatGPT')).toBeChecked();
  await expect(control(DRAFTS)).toBeChecked();
});
