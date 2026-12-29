import { test, expect } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectSound } from '../../../helpers/sound';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PATH = '/admin/settings/mcp';
const HOW = 'How connecting works';
const WHO = 'Who connects where';

test('an IT admin reads how connecting an assistant works', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell(PATH);
  const button = page.getByRole('button', { name: 'Guide' });
  await button.press('Enter');
  const guide = page.getByRole('dialog');
  await expect(guide).toHaveAccessibleName(HOW);
  await expect(guide.getByRole('region', { name: 'What you do' })).toBeVisible();
  await expect(guide.getByRole('region', { name: 'What each person does' })).toBeVisible();
  await expectSound(page);

  await test.step('and who connects where, in the same place', async () => {
    await guide.getByRole('button', { name: WHO }).press('Enter');
    await expect(guide).toHaveAccessibleName(WHO);
    await expect(guide.getByRole('table').getByRole('rowheader')).toHaveText([
      'Admins',
      'Managers and creators',
      'Auditors',
    ]);
    const back = guide.getByRole('button', { name: 'How it works' });
    await expect(back).toBeFocused();
    await expectSound(page);
    await back.press('Enter');
    await expect(guide).toHaveAccessibleName(HOW);
  });

  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(button).toBeFocused();
});

test('neither side of the guide has to scroll on a small laptop', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell(PATH);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Guide' }).click();
  const guide = page.getByRole('dialog');
  // The body of a dialog is a region of its own only while it scrolls.
  await expect(guide.getByRole('region', { name: HOW })).toHaveCount(0);
  await expect(guide.getByText(/^Off until you turn them on/)).toBeVisible();
  await expect(guide.getByText('“Which courses are still drafts?”')).toBeVisible();
  await guide.getByRole('button', { name: WHO }).click();
  await expect(guide.getByRole('table')).toBeVisible();
  await expect(guide.getByRole('region', { name: WHO })).toHaveCount(0);
});

test('the guide fits at every size', async ({ page, signInAs }) => {
  test.setTimeout(120_000);
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell(PATH);
  await page.getByRole('button', { name: 'Guide' }).click();
  const guide = page.getByRole('dialog');
  await atEverySize(page, async () => {
    await expect(guide.getByRole('button', { name: WHO })).toBeVisible();
  });
  await guide.getByRole('button', { name: WHO }).click();
  await atEverySize(page, async () => {
    await expect(guide.getByRole('button', { name: 'How it works' })).toBeVisible();
  });
});
