import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { changeToolElsewhere } from '../../../helpers/outside-tools-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PATH = '/admin/settings/outside-tools';
const NAME = 'Practice coach';
const HOME = 'https://coach.example.org/lti/launch';
const MINE = 'https://coach.example.org/lti/mine';
const THEIRS = 'https://coach.example.org/lti/theirs';

test.skip(noMockApi, 'changes the tool through the mock API');

test('lines that a colleague saved meanwhile are named, and what was typed stays', async ({
  page,
  signInAs,
  request,
}) => {
  test.setTimeout(180_000);
  const token = await signInAs('it-admin');
  await new AdminShellPage(page).openShell(PATH);
  await page.getByRole('button', { name: `Actions for ${NAME}` }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog');
  const lines = dialog.getByRole('textbox', { name: 'Redirect addresses', exact: true });
  const custom = dialog.getByRole('textbox', { name: /Custom parameters/ });
  const save = dialog.getByRole('button', { name: 'Save' });
  await lines.fill(`${HOME}\n${MINE}`);
  await custom.fill('level=mine');

  await changeToolElsewhere(request, token, NAME, {
    redirectUris: [HOME, THEIRS],
    custom: { level: 'theirs' },
  });
  await save.click();

  const said = dialog.getByRole('alert');
  await expect(said).toContainText('Someone else changed this tool meanwhile');
  await expect(said).toContainText(`The list of redirect addresses is now ${HOME}, ${THEIRS}.`);
  await expect(said).toContainText('The list of custom parameters is now level=theirs.');
  await expect(said).toBeInViewport();
  await expect(lines).toHaveValue(`${HOME}\n${MINE}`);
  await expect(custom).toHaveValue('level=mine');
  await atEverySize(page, async () => {
    await said.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport();
  });

  await save.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: `Actions for ${NAME}` }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(lines).toHaveValue(`${HOME}\n${MINE}`);
  await expect(custom).toHaveValue('level=mine');
});
