import { expect, test } from '../../../fixtures/test';
import { saveCoachElsewhere } from '../../../helpers/ai-coach-api';
import { changeToolElsewhere } from '../../../helpers/outside-tools-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const TOOL = 'Practice coach';

test.describe('a settings form that was open while someone else saved', () => {
  test('gives a tool no personal field back', async ({ page, request, signInAs }) => {
    const token = await signInAs('it-admin');
    await new AdminShellPage(page).openShell('/admin/settings/outside-tools');
    const tool = page.getByRole('list', { name: 'Outside tools' }).getByRole('listitem');
    await expect(tool).toContainText("Gets the learner's name");
    const dialog = page.getByRole('dialog');
    const edit = async (name: string) => {
      await page.getByRole('button', { name: `Actions for ${name}` }).click();
      await page.getByRole('menuitem', { name: 'Edit' }).click();
    };

    await edit(TOOL);
    await changeToolElsewhere(request, token, TOOL, { allowedFields: [] });
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Sales coach');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(tool).toContainText('Sales coach');
    await expect(tool).toContainText('Is not told who the learner is');

    await edit('Sales coach');
    await changeToolElsewhere(request, token, 'Sales coach', { allowedFields: ['email'] });
    await dialog.getByRole('checkbox', { name: 'Role' }).check();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(tool).toContainText("Gets the learner's email address, role");
  });

  test('leaves the AI coach switched off', async ({ page, request, signInAs }) => {
    const token = await signInAs('it-admin');
    await new AdminShellPage(page).openShell('/admin/settings/ai-coach');
    const shown = page.getByRole('switch', { name: 'Show the coach to learners' });
    await expect(shown).toBeChecked();
    await saveCoachElsewhere(request, token, {
      isOn: false,
      remembers: true,
      name: null,
      url: null,
    });
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Ada');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved. Learners see it')).toBeVisible();
    await expect(shown).not.toBeChecked();
    await page.reload();
    await expect(shown).not.toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Ada');
  });
});
