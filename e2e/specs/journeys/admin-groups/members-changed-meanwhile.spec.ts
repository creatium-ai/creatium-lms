import { expect, test } from '../../../fixtures/test';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { GroupsPage } from '../../../pages/groups-page';

const CHANGED = 'The people in this group were changed after you opened it';

test('a group others were put in meanwhile is only deleted once the new number was shown', async ({
  page,
  signInAs,
  request,
}) => {
  const groups = new GroupsPage(page);
  const token = await signInAs('it-admin');
  const id = GROUP_FIXTURES.empty;
  const addedAt = new Date().toISOString();
  await groups.openGroup(id);
  await groups.button('Delete group').click();
  await expect(groups.dialog).toContainText('Nobody is in it.');
  await controlPeople(request, token, {
    op: 'editGroup',
    id,
    patch: { members: [{ personId: FIXTURES.plain, sources: ['manual'], addedAt }] },
  });

  await groups.dialogButton('Delete group').click();
  await expect(groups.dialog.getByRole('alert')).toContainText(CHANGED);
  await expect(groups.dialog).toContainText('1 person is in it.');
  await expect(groups.heading('Empty group')).toBeVisible();
  await expectSound(page);

  await groups.dialogButton('Delete group').click();
  await expect(groups.main.getByText(/The group was deleted/)).toBeVisible();
});
