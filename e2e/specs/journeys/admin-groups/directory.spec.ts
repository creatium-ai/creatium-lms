import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectSound } from '../../../helpers/sound';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { GroupsPage } from '../../../pages/groups-page';

const LONG = `/${'Region/'.repeat(30)}Sales`;

test('an IT admin links a directory group, changes the link and removes it', async ({
  page,
  signInAs,
}) => {
  const groups = new GroupsPage(page);
  const path = groups.main.getByRole('textbox', { name: 'Directory group path' });
  await signInAs('it-admin');
  await groups.openGroup(GROUP_FIXTURES.byHand);

  await test.step('a path without a slash is refused, and focus goes there', async () => {
    await groups.button('Link directory group').click();
    await expect(path).toBeFocused();
    await path.fill('Sales');
    await groups.button('Save link').click();
    await expect(groups.main.getByText(/Enter the full path/)).toBeVisible();
    await expect(path).toBeFocused();
    await expectSound(page);
  });

  await test.step('a full path is saved and shown under the name', async () => {
    await path.fill(LONG);
    await groups.button('Save link').click();
    await expect(groups.main.getByText('Directory link saved.')).toBeVisible();
    await expect(groups.main.getByText(LONG)).toBeVisible();
    await expect(groups.button('Edit directory link')).toBeFocused();
    await expectNoHorizontalOverflow(page);
  });

  await test.step('unlinking asks first', async () => {
    await groups.button('Edit directory link').click();
    await groups.button('Unlink').click();
    await expect(groups.dialog).toContainText('Unlink this directory group?');
    await expectSound(page);
    await groups.dialogButton('Unlink').click();
    await expect(groups.main.getByText('Directory group unlinked.')).toBeVisible();
    await expect(groups.main.getByText(LONG)).toHaveCount(0);
  });
});
