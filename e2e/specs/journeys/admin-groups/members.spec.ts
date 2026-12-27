import { expect, test } from '../../../fixtures/test';
import { expectSound } from '../../../helpers/sound';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { GroupsPage } from '../../../pages/groups-page';

const PAGE_SIZE = 50;

test.describe('the people in a group', () => {
  test('an IT admin adds a person, then removes them', async ({ page, signInAs }) => {
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await groups.openGroup(GROUP_FIXTURES.byHand);
    await expect(groups.members).toHaveCount(3);

    await test.step('adding nobody asks for a person', async () => {
      await groups.openAdd();
      await groups.addButton.click();
      await expect(groups.addDialog.getByText('Choose a person to add.')).toBeVisible();
    });

    await test.step('the picker finds a person and adding shows them in the list', async () => {
      await groups.pick('li.wei', /Li Wei/);
      await expectSound(page);
      await groups.addButton.click();
      await expect(groups.addDialog.getByText('Li Wei was added.')).toBeVisible();
      await expect(groups.main.getByText('Li Wei', { exact: true })).toBeVisible();
      await expect(groups.main.getByText('4 people · Made by hand')).toBeVisible();
    });

    await test.step('a person already in the group is said to be', async () => {
      await groups.pick('li.wei', /Li Wei/);
      await groups.addButton.click();
      await expect(groups.addDialog.getByText('Li Wei was already in this group.')).toBeVisible();
    });

    await test.step('a deactivated person is listed but cannot be chosen', async () => {
      await groups.openPicker();
      await groups.pickerSearch.fill('petrova');
      await expect(groups.option(/Elena Petrova/)).toHaveAttribute('aria-disabled', 'true');
      await page.keyboard.press('Escape');
      await groups.closeAdd();
      await expect(groups.members).toHaveCount(4);
    });

    await test.step('Cancel keeps the person, and focus returns to their button', async () => {
      await groups.askRemove('Li Wei');
      await expect(groups.dialog).toContainText('Remove Li Wei from this group?');
      await expectSound(page);
      await groups.dialogButton('Cancel').click();
      await expect(groups.memberMenu('Li Wei')).toBeFocused();
    });

    await test.step('removing takes them out, and focus stays in the list', async () => {
      await groups.askRemove('Li Wei');
      await groups.dialogButton('Remove').click();
      await expect(groups.main.getByText('Li Wei was removed from this group.')).toBeVisible();
      await expect(groups.members).toHaveCount(3);
      await expect(groups.memberResults).toBeFocused();
    });
  });

  test('a large group is searched and paged', async ({ page, signInAs }) => {
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await groups.openGroup(GROUP_FIXTURES.large);
    await expect(groups.main.getByText('120 people · Made by hand')).toBeVisible();
    await expect(groups.members).toHaveCount(PAGE_SIZE);
    await expect(groups.pages('members')).toContainText('1\u201350 of 120');
    const first = (await groups.members.first().textContent()) ?? '';

    await groups.button('Next page').click();
    await expect(page).toHaveURL(/after=/);
    await expect(groups.memberResults).toBeFocused();
    await expect(groups.members.first()).not.toHaveText(first);
    await groups.button('Next page').click();
    await expect(groups.button('Next page')).toBeDisabled();
    await expect(groups.members).toHaveCount(20);
    await expect(groups.pages('members')).toContainText('Page 3 of 3');

    await groups.memberSearch.fill('sato');
    await expect(page).toHaveURL(/\?q=sato$/);
    await expect(groups.members.first()).toHaveText(/Sato/);
    const found = await groups.members.count();
    await expect(groups.pages('members')).toContainText(new RegExp(`of ${found}$`));
    await groups.memberSearch.fill('nobody here');
    await expect(groups.main.getByText('No members match that search')).toBeVisible();
    await expectSound(page);
    await groups.link('Clear search').click();
    await expect(groups.members).toHaveCount(PAGE_SIZE);
  });

  test('a group a sync keeps is read only, except people added by hand', async ({
    page,
    signInAs,
  }) => {
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await groups.openGroup(GROUP_FIXTURES.synced);

    await test.step('it says who keeps it, and offers no edit, add or delete', async () => {
      await expect(groups.main.getByText(/Your identity provider keeps this group/)).toBeVisible();
      await expect(groups.main.getByText(/people · Kept by sync/)).toBeVisible();
      await expect(groups.button('Edit group')).toHaveCount(0);
      await expect(groups.button('Add people')).toHaveCount(0);
      await expect(groups.button('Delete group')).toHaveCount(0);
      await expectSound(page);
    });

    await test.step('a row says only what is unusual', async () => {
      const row = (name: string) =>
        groups.memberResults
          .getByRole('listitem')
          .filter({ has: page.getByRole('link', { name, exact: true }) });
      await expect(row('Grace Mbeki')).not.toContainText(/active|sync/i);
      await expect(row('Farid Haddad')).toContainText('Added by hand');
      await expect(row('Ben Carter')).toContainText('Not signed in yet');
    });

    await test.step('only people added by hand can be removed', async () => {
      await expect(groups.members).toHaveCount(4);
      await expect(groups.memberMenu('Grace Mbeki')).toHaveCount(0);
      await groups.askRemove('Ben Carter');
      await groups.dialogButton('Remove').click();
      await expect(groups.members).toHaveCount(3);
    });

    await test.step('a person the sync also holds stays, and the page says why', async () => {
      await groups.askRemove('Farid Haddad');
      await groups.dialogButton('Remove').click();
      await expect(groups.alert).toContainText('a sync still keeps them in this group');
      await expect(groups.member('Farid Haddad')).toBeVisible();
      await expect(groups.memberMenu('Farid Haddad')).toHaveCount(0);
    });
  });
});
