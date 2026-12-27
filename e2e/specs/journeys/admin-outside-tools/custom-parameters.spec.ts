import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const TOOL = 'Practice coach';

test.skip(noMockApi, 'changes a tool of the mock API');

const dialog = (page: Page): Locator => page.getByRole('dialog');
const box = (page: Page): Locator =>
  dialog(page).getByRole('textbox', { name: 'Custom parameters', exact: true });
const save = (page: Page): Promise<void> =>
  dialog(page).getByRole('button', { name: 'Save' }).click();

async function edit(page: Page): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${TOOL}` }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
}

/** Saves a change, and opens the form again on a new page. */
async function saveAndReopen(page: Page): Promise<void> {
  // The page reads itself again after the change. A reload before that would cancel the request.
  const isRead = page.waitForEvent('requestfinished', (request) => /[?&]_rsc=/.test(request.url()));
  await save(page);
  const said = page.getByRole('main').getByRole('status').getByText('The tool was changed.');
  await expect(said).toBeVisible();
  await isRead;
  await page.reload();
  await edit(page);
}

test('the custom parameters of a tool are typed, corrected, kept and removed', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/settings/outside-tools');

  await edit(page);
  await box(page).fill('level=beginner\ncourse Id=7');
  await save(page);
  await expect(dialog(page).getByText(/^Line 2: a name can have letters/)).toBeInViewport();
  await expect(box(page)).toBeFocused();
  await expectSound(page);

  await box(page).fill('level=beginner\ncourseId=7\nnote=');
  await saveAndReopen(page);
  await expect(box(page)).toHaveValue('level=beginner\ncourseId=7\nnote=');

  await box(page).fill('');
  await saveAndReopen(page);
  await expect(box(page)).toHaveValue('');
});

test('the note about a variable, and a wrong line, fit every size', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/settings/outside-tools');
  await edit(page);
  await expect(dialog(page).getByText(/sent as it is written/)).toHaveCount(0);
  await box(page).fill('who=$Person.name.full\nlevel');
  await save(page);
  await atEverySize(page, async () => {
    await expect(dialog(page).getByText(/^Line 2 has no =/)).toBeVisible();
    await expect(dialog(page).getByText(/sent as it is written/)).toBeVisible();
  });
});
