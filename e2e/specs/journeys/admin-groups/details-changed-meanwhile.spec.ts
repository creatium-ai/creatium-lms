import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { GroupsPage } from '../../../pages/groups-page';

const THEIRS = { name: 'Reading circle', description: 'Two books a month.' };

test('a group name someone else changed meanwhile is told, and replaced on purpose', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const groups = new GroupsPage(page);
  const token = await signInAs('it-admin');
  const id = GROUP_FIXTURES.byHand;
  await groups.openGroup(id);
  await groups.button('Edit group').click();
  await controlPeople(request, token, { op: 'editGroup', id, patch: THEIRS });

  await groups.field('Name').fill('Book friends');
  await groups.button('Save').click();

  const alert = groups.main.getByRole('alert');
  await expect(alert).toContainText('Someone else changed this group meanwhile');
  await expect(alert).toContainText(`Name is now “${THEIRS.name}”.`);
  await expect(groups.field('Name')).toHaveValue('Book friends');
  await expect(groups.field('Description')).toHaveValue(THEIRS.description);
  await expectClearOfTabs(alert);
  if (!isMobile) {
    await atEverySize(page, () => expect(alert).toBeVisible());
  }

  await groups.button('Save').click();
  await expect(groups.heading('Book friends')).toBeVisible();
  await expect(groups.main.getByText(THEIRS.description)).toBeVisible();
});
